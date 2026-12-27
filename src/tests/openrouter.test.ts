import { describe, expect, it, vi } from 'vitest'
import {
  assertAllowedModel,
  buildModelList,
  chatWithFallback,
  DIAGNOSIS_CHAIN,
  FREE_ROUTER,
  HEADER_MAPPING_CHAIN,
  isFreeModel,
  MAX_TOKENS,
  VISION_CHAIN,
} from '../lib/openrouter'

describe('OpenRouter free-model guard and fallback', () => {
  it('allows only free model IDs by default', () => {
    expect(isFreeModel('nvidia/nemotron-3.5-super-vl:free')).toBe(true)
    expect(isFreeModel(FREE_ROUTER)).toBe(true)
    expect(isFreeModel('openai/gpt-4o')).toBe(false)
    expect(() => assertAllowedModel('openai/gpt-4o')).toThrow(/Paid model blocked/)
    expect(() => assertAllowedModel('openai/gpt-4o', true)).not.toThrow()
    expect(buildModelList(HEADER_MAPPING_CHAIN)).toEqual([...HEADER_MAPPING_CHAIN, FREE_ROUTER])
    expect(DIAGNOSIS_CHAIN[0]).toBe('particle-ai/particle-1:free')
    expect(VISION_CHAIN).toContain('nvidia/nemotron-3.5-super-vl:free')
    expect(MAX_TOKENS).toBeGreaterThanOrEqual(6000)
  })

  it('retries empty content and rotates to the free fallback chain', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '' } }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ model: 'openrouter/free', choices: [{ message: { content: '{"ok":true}' } }] }),
      })

    const result = await chatWithFallback({
      apiKey: 'test-key',
      chain: HEADER_MAPPING_CHAIN,
      messages: [{ role: 'user', content: 'map headers' }],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep: async () => undefined,
    })

    expect(result.content).toContain('ok')
    expect(fetchImpl).toHaveBeenCalled()
    const firstBody = JSON.parse((fetchImpl.mock.calls[0]?.[1] as { body: string }).body) as {
      max_tokens: number
      models: string[]
      model: string
    }
    expect(firstBody.max_tokens).toBe(6144)
    expect(firstBody.models.length).toBeGreaterThan(0)
    expect(firstBody.model.endsWith(':free') || firstBody.model === FREE_ROUTER).toBe(true)
    const headers = (fetchImpl.mock.calls[0]?.[1] as { headers: Record<string, string> }).headers
    expect(headers['HTTP-Referer']).toContain('smb-local-analytics')
    expect(headers['X-Title']).toBe('SMB Local Analytics')
  })
})
