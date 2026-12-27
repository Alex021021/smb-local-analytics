import type { AdSpendEntry, NormalizedRecord, Platform, RecordStatus } from '../types'
import { dedupeRecords, mergeAdSpend, rebuildQuality } from './clean'
import { addDays, monthKey, parseDate } from './dates'
import { reconstructMeituanOriginal } from './meituan'
import { parseMoney, round2 } from './money'
import { todayIso } from './period'
import { parseStatus } from './status'

export type ConnectorId = 'meituan' | 'douyin' | 'xiaohongshu' | 'custom'
export type AuthMode = 'bearer' | 'apiKey' | 'oauth'
export type ConnectionStatus = 'disconnected' | 'connected' | 'demo' | 'error'
export type AutoSyncInterval = '15m' | '1h' | 'daily'

export interface ConnectorConfig {
  id: ConnectorId
  endpoint: string
  authMode: AuthMode
  token: string
  appId: string
  storeId: string
  startDate: string
  endDate: string
  autoSync: boolean
  autoSyncInterval: AutoSyncInterval
  status: ConnectionStatus
  lastSyncAt: string
  lastMessage: string
}

export interface SyncHistoryEntry {
  id: string
  connectorId: ConnectorId | 'all'
  at: string
  recordsPulled: number
  duplicatesSkipped: number
  ok: boolean
  message: string
  demo: boolean
}

export interface ConnectorPayload {
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
}

export interface SyncApplyResult {
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
  duplicatesRemoved: number
  refundUpdatesApplied: number
  recordsPulled: number
}

const CONNECTORS_KEY = 'smb.connectors.v1'
const HISTORY_KEY = 'smb.syncHistory.v1'

export const CONNECTOR_IDS: ConnectorId[] = ['meituan', 'douyin', 'xiaohongshu', 'custom']

export const CONNECTOR_DEFAULTS: Record<ConnectorId, { endpoint: string; platform: Platform; labelZh: string; labelEn: string }> = {
  meituan: {
    endpoint: 'https://your-proxy.example/sync/meituan',
    platform: 'meituan',
    labelZh: '美团 / 大众点评开放平台',
    labelEn: 'Meituan / Dianping Open Platform',
  },
  douyin: {
    endpoint: 'https://your-proxy.example/sync/douyin',
    platform: 'douyin',
    labelZh: '抖音来客开放平台',
    labelEn: 'Douyin Laike Open Platform',
  },
  xiaohongshu: {
    endpoint: 'https://your-proxy.example/sync/xiaohongshu',
    platform: 'xiaohongshu',
    labelZh: '小红书开放平台',
    labelEn: 'Xiaohongshu Open Platform',
  },
  custom: {
    endpoint: 'https://your-worker.example/webhook/smb-sync',
    platform: 'unknown',
    labelZh: '自定义同步代理 / Webhook API',
    labelEn: 'Custom sync proxy / Webhook API',
  },
}

export function defaultConnector(id: ConnectorId, now = new Date()): ConnectorConfig {
  const today = todayIso(now)
  return {
    id,
    endpoint: CONNECTOR_DEFAULTS[id].endpoint,
    authMode: id === 'custom' ? 'bearer' : 'oauth',
    token: '',
    appId: '',
    storeId: '',
    startDate: addDays(today, -13),
    endDate: today,
    autoSync: false,
    autoSyncInterval: '1h',
    status: 'disconnected',
    lastSyncAt: '',
    lastMessage: '',
  }
}

export function defaultConnectors(now = new Date()): ConnectorConfig[] {
  return CONNECTOR_IDS.map((id) => defaultConnector(id, now))
}

export function loadConnectors(now = new Date()): ConnectorConfig[] {
  if (typeof localStorage === 'undefined') return defaultConnectors(now)
  try {
    const raw = localStorage.getItem(CONNECTORS_KEY)
    if (!raw) return defaultConnectors(now)
    const parsed = JSON.parse(raw) as ConnectorConfig[]
    const byId = new Map(parsed.map((item) => [item.id, item]))
    return CONNECTOR_IDS.map((id) => ({ ...defaultConnector(id, now), ...byId.get(id), id }))
  } catch {
    return defaultConnectors(now)
  }
}

export function saveConnectors(connectors: ConnectorConfig[]): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(CONNECTORS_KEY, JSON.stringify(connectors))
}

export function clearConnectorCredentials(): ConnectorConfig[] {
  const cleared = loadConnectors().map((item) => ({
    ...item,
    token: '',
    appId: '',
    storeId: '',
    status: 'disconnected' as const,
    lastMessage: '',
    autoSync: false,
  }))
  saveConnectors(cleared)
  return cleared
}

export function loadSyncHistory(): SyncHistoryEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    return JSON.parse(raw) as SyncHistoryEntry[]
  } catch {
    return []
  }
}

export function saveSyncHistory(entries: SyncHistoryEntry[]): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 40)))
}

export function appendSyncHistory(entry: SyncHistoryEntry): SyncHistoryEntry[] {
  const next = [entry, ...loadSyncHistory()].slice(0, 40)
  saveSyncHistory(next)
  return next
}

export function autoSyncMs(interval: AutoSyncInterval): number {
  if (interval === '15m') return 15 * 60 * 1000
  if (interval === 'daily') return 24 * 60 * 60 * 1000
  return 60 * 60 * 1000
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function text(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value != null && String(value).trim()) return String(value).trim()
  }
  return ''
}

function money(row: Record<string, unknown>, keys: string[]): number {
  for (const key of keys) {
    if (row[key] != null && row[key] !== '') return parseMoney(row[key])
  }
  return 0
}

function inferPlatform(value: string, fallback: Platform): Platform {
  if (/点评|dianping/i.test(value)) return 'dianping'
  if (/美团|meituan/i.test(value)) return 'meituan'
  if (/抖音|来客|douyin/i.test(value)) return 'douyin'
  if (/小红书|xiaohongshu|xhs/i.test(value)) return 'xiaohongshu'
  return fallback
}

function parseCsv(textBody: string): Record<string, unknown>[] {
  const lines = textBody.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2) return []
  const headers = splitCsvLine(lines[0] as string)
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line)
    const row: Record<string, unknown> = {}
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? ''
    })
    return row
  })
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === ',' && !quoted) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

function extractRows(payload: unknown): { records: Record<string, unknown>[]; adSpend: Record<string, unknown>[] } {
  if (typeof payload === 'string') {
    const trimmed = payload.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return extractRows(JSON.parse(trimmed) as unknown)
    }
    return { records: parseCsv(trimmed), adSpend: [] }
  }
  if (Array.isArray(payload)) {
    return { records: payload.map(asRecord), adSpend: [] }
  }
  const root = asRecord(payload)
  const records = (root.records ?? root.data ?? root.orders ?? root.items ?? root.list ?? []) as unknown
  const adSpend = (root.adSpend ?? root.ads ?? root.ad_spend ?? []) as unknown
  return {
    records: Array.isArray(records) ? records.map(asRecord) : [],
    adSpend: Array.isArray(adSpend) ? adSpend.map(asRecord) : [],
  }
}

export function normalizeApiRecord(
  row: Record<string, unknown>,
  connectorId: ConnectorId,
  index: number,
): NormalizedRecord {
  const fallback = CONNECTOR_DEFAULTS[connectorId].platform
  const platform = inferPlatform(text(row, ['platform', '平台', 'channel', '渠道']), fallback === 'unknown' ? 'xiaohongshu' : fallback)
  const statusText = text(row, ['status', '状态', '券码状态', 'couponStatus'])
  const flowType = text(row, ['flowType', '流水类型'])
  let status: RecordStatus = parseStatus(statusText, flowType)
  const verifiedAt = parseDate(text(row, ['verifiedAt', '核销时间', '消费时间', 'verifyTime']))
  const soldAt = parseDate(text(row, ['soldAt', '售卖时间', '下单时间', 'orderTime', 'payTime']))
  if (status === 'unknown') status = verifiedAt ? 'verified' : 'sold'
  const soldAmount = money(row, ['soldAmount', '售卖金额', '售价', 'gmv', 'amount'])
  const paidAmount = money(row, ['paidAmount', '商品实付', '订单实收', 'paid']) || soldAmount
  const verifiedAmount = status === 'verified' ? money(row, ['verifiedAmount', '核销金额']) || paidAmount || soldAmount : 0
  const platformFee = money(row, ['platformFee', '服务费', '软件服务费', '平台费用'])
  const creatorCommission = money(row, ['creatorCommission', '达人佣金'])
  const extraCommission = money(row, ['extraCommission', '增量宝佣金'])
  const merchantPromo = money(row, ['merchantPromo', '商家承担促销费', '商家促销'])
  const merchantRefund = money(row, ['merchantRefund', '商家承担退款', '退款'])
  const netReceivable =
    money(row, ['netReceivable', '商家应得', '商家实收']) ||
    (status === 'verified' ? round2(verifiedAmount - platformFee - creatorCommission - extraCommission - merchantPromo) : 0)
  const productName = text(row, ['productName', '商品名称', '套餐名称', 'skuName', '商品']) || '未命名商品'
  const couponCode = text(row, ['couponCode', '券号', '券码', 'coupon'])
  const orderId = text(row, ['orderId', '订单号', '所属订单ID', 'order_id'])
  const record: NormalizedRecord = {
    id: `api-${connectorId}-${orderId || couponCode || index}`,
    sourceFile: `api:${connectorId}`,
    sheetName: connectorId,
    platform,
    kind: platform === 'meituan' || platform === 'dianping' ? 'settlement' : 'sale',
    orderId,
    subOrderId: text(row, ['subOrderId', '子订单ID']),
    couponCode,
    couponId: text(row, ['couponId', '券ID']),
    redemptionId: text(row, ['redemptionId', '核销记录ID']),
    packageId: text(row, ['packageId', '套餐ID']),
    productName,
    skuName: text(row, ['skuName', 'sku']) || productName,
    aliasName: productName,
    status,
    originalPrice: money(row, ['originalPrice', '原价']),
    soldAmount: soldAmount || paidAmount,
    paidAmount,
    verifiedAmount,
    netReceivable,
    platformFee,
    creatorCommission,
    extraCommission,
    merchantPromo,
    platformSubsidy: money(row, ['platformSubsidy', '平台补贴']),
    merchantRefund,
    soldAt,
    verifiedAt,
    month: monthKey(verifiedAt || soldAt),
    city: text(row, ['city', '门店城市', '城市']),
    storeName: text(row, ['storeName', '门店名称', '美团门店名称']),
    channel: text(row, ['channel', '成交渠道']) || 'API',
    creatorRole: text(row, ['creatorRole', '带货角色']),
    settlementStatus: text(row, ['settlementStatus', '结算状态']),
    paymentStatus: text(row, ['paymentStatus', '支付状态']) || '已付款',
    flowType,
    isMultiUse: /次卡|次券|多次/.test(productName),
    raw: Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value ?? '')])),
  }
  if ((record.platform === 'meituan' || record.platform === 'dianping') && !record.originalPrice) {
    record.originalPrice = reconstructMeituanOriginal(record)
  }
  return record
}

export function normalizeApiAdSpend(row: Record<string, unknown>, connectorId: ConnectorId, index: number): AdSpendEntry {
  const platformText = text(row, ['platform', '平台', 'channel', '渠道'])
  const platform = inferPlatform(platformText, CONNECTOR_DEFAULTS[connectorId].platform === 'unknown' ? 'meituan' : CONNECTOR_DEFAULTS[connectorId].platform)
  return {
    id: `api-ad-${connectorId}-${index}`,
    platform,
    channel: platformText || CONNECTOR_DEFAULTS[connectorId].labelZh,
    month: monthKey(text(row, ['month', '月份', 'adMonth'])) || text(row, ['month', '月份']),
    amount: money(row, ['amount', '推广花费', 'adAmount', 'spend']),
    note: `api:${connectorId}`,
  }
}

export function normalizeApiPayload(payload: unknown, connectorId: ConnectorId): ConnectorPayload {
  const extracted = extractRows(payload)
  return {
    records: extracted.records.map((row, index) => normalizeApiRecord(row, connectorId, index)),
    adSpend: extracted.adSpend.map((row, index) => normalizeApiAdSpend(row, connectorId, index)).filter((entry) => entry.month && entry.amount),
  }
}

export function applySyncedPayload(
  existingRecords: NormalizedRecord[],
  existingAds: AdSpendEntry[],
  payload: ConnectorPayload,
): SyncApplyResult {
  const deduped = dedupeRecords([...existingRecords, ...payload.records])
  const nextAds = mergeAdSpend(existingAds, payload.adSpend)
  return {
    records: deduped.records,
    adSpend: nextAds,
    duplicatesRemoved: deduped.duplicatesRemoved,
    refundUpdatesApplied: deduped.refundUpdatesApplied,
    recordsPulled: payload.records.length,
  }
}

export function corsGuidance(lang: 'zh' | 'en'): string {
  return lang === 'zh'
    ? '浏览器直连美团 / 抖音 / 小红书官方开放平台通常会被 CORS 拦截，且 AppSecret 不能放在前端。请部署 examples/sync-proxy 中的 Node 或 Cloudflare Worker 代理，把官方接口转到可跨域的 JSON/CSV。详见 docs/api-connector-guide.md。也可先点「一键模拟 API 同步」体验完整流程。'
    : 'Direct browser calls to official Meituan / Douyin / Xiaohongshu Open Platform APIs are usually blocked by CORS, and AppSecret must stay on a server. Deploy the Node or Cloudflare Worker proxy in examples/sync-proxy, then point this card at that JSON/CSV endpoint. See docs/api-connector-guide.md. You can also use Demo API Sync to try the full loop.'
}

function authHeaders(config: ConnectorConfig): HeadersInit {
  const headers: Record<string, string> = { Accept: 'application/json, text/csv, text/plain' }
  if (config.authMode === 'apiKey' && config.token) headers['X-API-Key'] = config.token
  if ((config.authMode === 'bearer' || config.authMode === 'oauth') && config.token) {
    headers.Authorization = `Bearer ${config.token}`
  }
  if (config.appId) headers['X-App-Id'] = config.appId
  if (config.storeId) headers['X-Store-Id'] = config.storeId
  return headers
}

function buildUrl(config: ConnectorConfig): string {
  const url = new URL(config.endpoint)
  if (config.startDate) url.searchParams.set('start', config.startDate)
  if (config.endDate) url.searchParams.set('end', config.endDate)
  if (config.storeId) url.searchParams.set('storeId', config.storeId)
  if (config.appId) url.searchParams.set('appId', config.appId)
  url.searchParams.set('platform', config.id)
  return url.toString()
}

export async function testConnector(
  config: ConnectorConfig,
  lang: 'zh' | 'en' = 'zh',
): Promise<{ ok: boolean; demo: boolean; message: string }> {
  if (!config.endpoint || config.endpoint.includes('your-proxy.example') || config.endpoint.includes('your-worker.example')) {
    return {
      ok: true,
      demo: true,
      message:
        lang === 'zh'
          ? '当前仍是示例地址。可先用模拟同步；接入真实数据请填写自建代理 URL。'
          : 'This is still the placeholder endpoint. Use demo sync, or paste your self-hosted proxy URL.',
    }
  }
  try {
    const response = await fetch(buildUrl(config), { method: 'GET', headers: authHeaders(config) })
    if (!response.ok) {
      return {
        ok: false,
        demo: false,
        message: lang === 'zh' ? `连接失败：HTTP ${response.status}` : `Connection failed: HTTP ${response.status}`,
      }
    }
    return {
      ok: true,
      demo: false,
      message: lang === 'zh' ? `连接成功（HTTP ${response.status}）。` : `Connected (HTTP ${response.status}).`,
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      demo: false,
      message: `${lang === 'zh' ? '无法访问接口。' : 'Could not reach the endpoint.'} ${detail}. ${corsGuidance(lang)}`,
    }
  }
}

export async function fetchConnectorPayload(config: ConnectorConfig): Promise<ConnectorPayload> {
  const response = await fetch(buildUrl(config), { method: 'GET', headers: authHeaders(config) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('json') ? await response.json() : await response.text()
  return normalizeApiPayload(body, config.id)
}

function mulberry32(seed: number): () => number {
  let t = seed
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

const DEMO_SKUS = ['燕麦拿铁', '黄油可颂', '巴斯克芝士蛋糕', '周末双人下午茶']

export function buildDemoApiPayload(
  connectorId: ConnectorId,
  existing: NormalizedRecord[] = [],
  now = new Date(),
): ConnectorPayload {
  const rand = mulberry32(connectorId.length * 97 + now.getDate() * 13)
  const platform: Platform = connectorId === 'custom' ? 'meituan' : connectorId === 'meituan' ? 'meituan' : connectorId
  const today = todayIso(now)
  const records: NormalizedRecord[] = []
  const duplicateSource = existing
    .filter((record) => (connectorId === 'custom' ? true : record.platform === platform || (connectorId === 'meituan' && record.platform === 'dianping')))
    .slice(0, 3)

  for (const source of duplicateSource) {
    records.push({
      ...source,
      id: `api-dup-${connectorId}-${source.id}`,
      sourceFile: `api:${connectorId}`,
      sheetName: connectorId,
    })
  }

  for (let i = 0; i < 12; i += 1) {
    const day = addDays(today, -Math.floor(rand() * 10))
    const sku = DEMO_SKUS[Math.floor(rand() * DEMO_SKUS.length)] as string
    const soldAmount = sku === '周末双人下午茶' ? 98 : sku === '巴斯克芝士蛋糕' ? 32 : sku === '黄油可颂' ? 16 : 28
    const verified = rand() > 0.2
    const status: RecordStatus = verified ? 'verified' : rand() > 0.5 ? 'refunded' : 'sold'
    const platformFee = round2(soldAmount * (platform === 'douyin' ? 0.06 : platform === 'xiaohongshu' ? 0.05 : 0.08))
    const merchantPromo = platform === 'meituan' ? round2(soldAmount * 0.06) : 0
    const merchantRefund = status === 'refunded' ? soldAmount : 0
    const netReceivable = status === 'verified' ? round2(soldAmount - platformFee - merchantPromo) : 0
    const coupon = `API${connectorId.slice(0, 3).toUpperCase()}${today.replace(/-/g, '')}${String(i).padStart(2, '0')}`
    const record: NormalizedRecord = {
      id: `api-${connectorId}-${coupon}`,
      sourceFile: `api:${connectorId}`,
      sheetName: connectorId,
      platform,
      kind: platform === 'meituan' ? 'settlement' : 'sale',
      orderId: `50${String(10000000000000000 + i + connectorId.length).slice(0, 17)}`,
      subOrderId: platform === 'douyin' ? `71${String(10000000000000000 + i).slice(0, 17)}` : '',
      couponCode: coupon,
      couponId: coupon.slice(0, 12),
      redemptionId: status === 'verified' ? `33${coupon.slice(-10)}` : '',
      packageId: `PKG-${sku}`,
      productName: sku,
      skuName: sku,
      aliasName: sku,
      status,
      originalPrice: 0,
      soldAmount,
      paidAmount: soldAmount,
      verifiedAmount: status === 'verified' ? soldAmount : 0,
      netReceivable,
      platformFee: status === 'verified' || platform === 'douyin' ? platformFee : 0,
      creatorCommission: 0,
      extraCommission: 0,
      merchantPromo,
      platformSubsidy: 0,
      merchantRefund,
      soldAt: `${day} 12:0${i % 9}:00`,
      verifiedAt: status === 'verified' ? `${day} 18:1${i % 9}:00` : '',
      month: monthKey(day),
      city: '上海',
      storeName: '巷口烘焙研究所',
      channel: 'API模拟',
      creatorRole: '商家自播',
      settlementStatus: status === 'verified' ? '已结算' : '未结算',
      paymentStatus: '已付款',
      flowType: status === 'refunded' ? '退款' : '消费',
      isMultiUse: false,
      raw: { demo: 'true', connectorId },
    }
    if (record.platform === 'meituan') {
      record.originalPrice = reconstructMeituanOriginal(record)
    } else {
      record.originalPrice = round2(soldAmount * 1.15)
    }
    records.push(record)
  }

  const month = monthKey(today)
  const adSpend: AdSpendEntry[] = [
    {
      id: `api-ad-${connectorId}-${month}`,
      platform,
      channel: `${CONNECTOR_DEFAULTS[connectorId].labelZh} 同步`,
      month,
      amount: 80 + Math.round(rand() * 40),
      note: `api:${connectorId}`,
    },
  ]

  return { records, adSpend }
}

export function qualityAfterSync(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: Parameters<typeof rebuildQuality>[2],
  extras: { recordsPulled: number; duplicatesRemoved: number; refundUpdatesApplied: number },
) {
  return rebuildQuality(records, adSpend, aliases, {
    filesImported: 1,
    rowsRead: extras.recordsPulled,
    duplicatesRemoved: extras.duplicatesRemoved,
    refundUpdatesApplied: extras.refundUpdatesApplied,
  })
}
