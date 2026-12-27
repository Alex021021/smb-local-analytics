export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const FREE_ROUTER = 'openrouter/free'
export const MAX_TOKENS = 6144
export const DAILY_FREE_LIMIT = 50

export const HEADER_MAPPING_CHAIN = [
  'nvidia/nemotron-3.5-super-vl:free',
  'prime-intellect/intellect-4:free',
  'particle-ai/particle-1:free',
] as const

export const DIAGNOSIS_CHAIN = [
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'prime-intellect/intellect-4:free',
] as const

export const VISION_CHAIN = [
  'nvidia/nemotron-3.5-super-vl:free',
  'particle-ai/particle-1:free',
] as const

export type ModelChain = readonly string[]

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>
}

export interface OpenRouterOptions {
  apiKey: string
  chain: ModelChain
  messages: ChatMessage[]
  allowPaidModels?: boolean
  jsonMode?: boolean
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export interface OpenRouterResult {
  content: string
  model: string
  attempts: number
}

const RETRY_STATUSES = new Set([404, 429, 502, 503])

export function isFreeModel(model: string): boolean {
  return model === FREE_ROUTER || model.endsWith(':free')
}

export function assertAllowedModel(model: string, allowPaidModels = false): void {
  if (isFreeModel(model)) return
  if (allowPaidModels) return
  throw new Error(`Paid model blocked: ${model}. Enable the paid-model opt-in to continue.`)
}

export function buildModelList(chain: ModelChain, allowPaidModels = false): string[] {
  const models = [...chain, FREE_ROUTER]
  for (const model of models) assertAllowedModel(model, allowPaidModels)
  return models.slice(0, 4)
}

export function dailyUsageKey(date = new Date()): string {
  return `smb.openrouter.usage.${date.toISOString().slice(0, 10)}`
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readDailyUsage(): number {
  try {
    return Number(storage()?.getItem(dailyUsageKey()) || '0')
  } catch {
    return 0
  }
}

export function bumpDailyUsage(): number {
  const next = readDailyUsage() + 1
  storage()?.setItem(dailyUsageKey(), String(next))
  return next
}

function extractContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const choices = (payload as { choices?: Array<{ message?: { content?: unknown } }> }).choices
  const content = choices?.[0]?.message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim()
  }
  return ''
}

async function defaultSleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

export async function chatWithFallback(options: OpenRouterOptions): Promise<OpenRouterResult> {
  const fetchImpl = options.fetchImpl ?? fetch
  const sleep = options.sleep ?? defaultSleep
  const models = buildModelList(options.chain, options.allowPaidModels)
  let attempts = 0
  let lastError = 'OpenRouter request failed'

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index] as string
    const fallbacks = models.slice(index, index + 3)
    for (let retry = 0; retry < 3; retry += 1) {
      attempts += 1
      try {
        const response = await fetchImpl(OPENROUTER_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://alex021021.github.io/smb-local-analytics/',
            'X-Title': 'SMB Local Analytics',
          },
          body: JSON.stringify({
            model,
            models: fallbacks,
            messages: options.messages,
            max_tokens: MAX_TOKENS,
            temperature: 0.2,
            ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
          }),
        })

        if (RETRY_STATUSES.has(response.status)) {
          lastError = `HTTP ${response.status}`
          await sleep(400 * 2 ** retry)
          continue
        }
        if (!response.ok) {
          lastError = `HTTP ${response.status}`
          break
        }
        const payload = await response.json()
        const content = extractContent(payload)
        if (!content) {
          lastError = 'Empty content'
          await sleep(400 * 2 ** retry)
          continue
        }
        bumpDailyUsage()
        const usedModel =
          typeof (payload as { model?: string }).model === 'string'
            ? ((payload as { model: string }).model)
            : model
        return { content, model: usedModel, attempts }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error)
        await sleep(400 * 2 ** retry)
      }
    }
  }

  throw new Error(lastError)
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1))
    }
    throw new Error('Model did not return JSON')
  }
}

export const REPORT_CACHE_PREFIX = 'smb.reportCache.'

export function readCachedReport(hash: string): string | null {
  return storage()?.getItem(`${REPORT_CACHE_PREFIX}${hash}`) ?? null
}

export function writeCachedReport(hash: string, markdown: string): void {
  storage()?.setItem(`${REPORT_CACHE_PREFIX}${hash}`, markdown)
}
