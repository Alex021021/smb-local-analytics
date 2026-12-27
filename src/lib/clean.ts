import type {
  AdSpendEntry,
  ColumnMapping,
  DataQualityReport,
  ImportDraft,
  NormalizedRecord,
  Platform,
  ProductAlias,
  RawRow,
} from '../types'
import { applyAliases } from './aliases'
import { monthKey, parseDate } from './dates'
import { preserveId } from './ids'
import { centsToYuan, looksLikeCents, parseMoney, round2 } from './money'
import { validateMeituanRecords } from './meituan'
import { isRefundLike, parseStatus, statusRank } from './status'

const MONEY_FIELDS: Array<keyof ColumnMapping> = [
  'originalPrice',
  'soldAmount',
  'paidAmount',
  'verifiedAmount',
  'netReceivable',
  'platformFee',
  'creatorCommission',
  'extraCommission',
  'merchantPromo',
  'platformSubsidy',
  'merchantRefund',
  'adAmount',
]

function cell(row: RawRow, mapping: ColumnMapping, field: keyof ColumnMapping): string {
  const header = mapping[field]
  if (!header) return ''
  return row[header] ?? ''
}

function money(row: RawRow, mapping: ColumnMapping, field: keyof ColumnMapping, convertCents: boolean): number {
  const value = parseMoney(cell(row, mapping, field))
  return convertCents ? centsToYuan(value) : value
}

function kindFor(platform: Platform): NormalizedRecord['kind'] {
  if (platform === 'redemption') return 'redemption'
  if (platform === 'meituan' || platform === 'dianping') return 'settlement'
  if (platform === 'adspend') return 'adspend'
  return 'sale'
}

function recordKey(record: NormalizedRecord): string {
  if (record.redemptionId) return `${record.platform}|rid|${record.redemptionId}`
  if (record.kind === 'redemption' && record.couponCode && record.verifiedAt) {
    return `${record.platform}|coupon-time|${record.couponCode}|${record.verifiedAt}`
  }
  if (record.subOrderId) return `${record.platform}|sub|${record.subOrderId}`
  if (record.couponCode) return `${record.platform}|coupon|${record.couponCode}`
  if (record.orderId) return `${record.platform}|order|${record.orderId}`
  return `${record.platform}|fallback|${record.productName}|${record.soldAt}|${record.verifiedAt}|${record.soldAmount}`
}

export function detectCentsHint(rows: RawRow[], mapping: ColumnMapping): boolean {
  const headers = Object.values(mapping).join('|')
  if (headers.includes('分') && !headers.includes('分钟')) return true
  const samples: number[] = []
  for (const row of rows.slice(0, 40)) {
    for (const field of MONEY_FIELDS) {
      const header = mapping[field]
      if (!header) continue
      const value = parseMoney(row[header])
      if (value) samples.push(value)
    }
  }
  return looksLikeCents(samples)
}

export function normalizeDraft(draft: ImportDraft): { records: NormalizedRecord[]; adSpend: AdSpendEntry[] } {
  if (draft.platform === 'adspend') {
    const adSpend = draft.rows.map((row, index) => {
      const platformText = cell(row, draft.mapping, 'adPlatform')
      return {
        id: `ad-${draft.fileName}-${index}`,
        platform: inferAdPlatform(platformText),
        channel: platformText || '推广',
        month: monthKey(cell(row, draft.mapping, 'adMonth')) || cell(row, draft.mapping, 'adMonth'),
        amount: money(row, draft.mapping, 'adAmount', draft.centsToYuan),
        note: draft.fileName,
      }
    })
    return { records: [], adSpend }
  }

  const records = draft.rows.map((row, index) => {
    const statusText = cell(row, draft.mapping, 'status')
    const flowType = cell(row, draft.mapping, 'flowType')
    let status = parseStatus(statusText, flowType)
    const verifiedAt = parseDate(cell(row, draft.mapping, 'verifiedAt'))
    const soldAt = parseDate(cell(row, draft.mapping, 'soldAt'))
    const soldAmount = money(row, draft.mapping, 'soldAmount', draft.centsToYuan)
    const paidAmount = money(row, draft.mapping, 'paidAmount', draft.centsToYuan)
    const originalPrice = money(row, draft.mapping, 'originalPrice', draft.centsToYuan)
    let verifiedAmount = money(row, draft.mapping, 'verifiedAmount', draft.centsToYuan)
    const netReceivable = money(row, draft.mapping, 'netReceivable', draft.centsToYuan)
    const merchantRefund = money(row, draft.mapping, 'merchantRefund', draft.centsToYuan)
    const productName =
      cell(row, draft.mapping, 'productName') ||
      cell(row, draft.mapping, 'skuName') ||
      '未命名商品'
    const skuName = cell(row, draft.mapping, 'skuName')
    const isMultiUse = /次卡|次券|多次/.test(`${productName}${skuName}${statusText}`)

    if (status === 'unknown') {
      if (draft.platform === 'redemption' || verifiedAt) status = 'verified'
      else if (draft.platform === 'meituan' || draft.platform === 'dianping') status = merchantRefund > 0 ? 'refunded' : 'verified'
      else status = 'sold'
    }

    if (!verifiedAmount && (status === 'verified' || draft.platform === 'redemption')) {
      verifiedAmount = paidAmount || soldAmount || originalPrice
    }

    const gmv = soldAmount || paidAmount || originalPrice
    const month = monthKey(verifiedAt || soldAt)

    return {
      id: `${draft.fileName}-${draft.sheetName}-${index}`,
      sourceFile: draft.fileName,
      sheetName: draft.sheetName,
      platform: draft.platform === 'unknown' ? 'xiaohongshu' : draft.platform,
      kind: kindFor(draft.platform),
      orderId: preserveId(cell(row, draft.mapping, 'orderId')),
      subOrderId: preserveId(cell(row, draft.mapping, 'subOrderId')),
      couponCode: preserveId(cell(row, draft.mapping, 'couponCode')),
      couponId: preserveId(cell(row, draft.mapping, 'couponId')),
      redemptionId: preserveId(cell(row, draft.mapping, 'redemptionId')),
      packageId: preserveId(cell(row, draft.mapping, 'packageId')),
      productName,
      skuName,
      aliasName: productName,
      status,
      originalPrice,
      soldAmount: gmv,
      paidAmount: paidAmount || gmv,
      verifiedAmount: status === 'verified' ? verifiedAmount || gmv : 0,
      netReceivable,
      platformFee: money(row, draft.mapping, 'platformFee', draft.centsToYuan),
      creatorCommission: money(row, draft.mapping, 'creatorCommission', draft.centsToYuan),
      extraCommission: money(row, draft.mapping, 'extraCommission', draft.centsToYuan),
      merchantPromo: money(row, draft.mapping, 'merchantPromo', draft.centsToYuan),
      platformSubsidy: money(row, draft.mapping, 'platformSubsidy', draft.centsToYuan),
      merchantRefund,
      soldAt,
      verifiedAt,
      month,
      city: cell(row, draft.mapping, 'city'),
      storeName: cell(row, draft.mapping, 'storeName'),
      channel: cell(row, draft.mapping, 'channel'),
      creatorRole: cell(row, draft.mapping, 'creatorRole'),
      settlementStatus: cell(row, draft.mapping, 'settlementStatus'),
      paymentStatus: cell(row, draft.mapping, 'paymentStatus'),
      flowType,
      isMultiUse,
      raw: row,
    } satisfies NormalizedRecord
  })

  return { records, adSpend: [] }
}

export function inferAdPlatform(text: string): Platform {
  if (/抖音|巨量|来客/.test(text)) return 'douyin'
  if (/点评/.test(text)) return 'dianping'
  if (/美团|推广通/.test(text)) return 'meituan'
  if (/小红书|聚光/.test(text)) return 'xiaohongshu'
  return 'unknown'
}

export function dedupeRecords(records: NormalizedRecord[]): {
  records: NormalizedRecord[]
  duplicatesRemoved: number
  refundUpdatesApplied: number
} {
  const map = new Map<string, NormalizedRecord>()
  let duplicatesRemoved = 0
  let refundUpdatesApplied = 0

  for (const record of records) {
    const key = record.isMultiUse && record.redemptionId
      ? `${record.platform}|multi|${record.redemptionId}`
      : recordKey(record)
    const existing = map.get(key)
    if (!existing) {
      map.set(key, record)
      continue
    }
    duplicatesRemoved += 1
    const incomingRank = statusRank(record.status)
    const existingRank = statusRank(existing.status)
    if (incomingRank > existingRank || (isRefundLike(record.status) && !isRefundLike(existing.status))) {
      if (isRefundLike(record.status)) refundUpdatesApplied += 1
      map.set(key, mergeRecords(existing, record))
    } else {
      map.set(key, mergeRecords(record, existing))
    }
  }

  return {
    records: [...map.values()],
    duplicatesRemoved,
    refundUpdatesApplied,
  }
}

function mergeRecords(older: NormalizedRecord, newer: NormalizedRecord): NormalizedRecord {
  return {
    ...older,
    ...newer,
    soldAmount: newer.soldAmount || older.soldAmount,
    paidAmount: newer.paidAmount || older.paidAmount,
    verifiedAmount: newer.verifiedAmount || older.verifiedAmount,
    netReceivable: newer.netReceivable || older.netReceivable,
    soldAt: newer.soldAt || older.soldAt,
    verifiedAt: newer.verifiedAt || older.verifiedAt,
    month: newer.month || older.month,
    productName: newer.productName || older.productName,
    aliasName: newer.aliasName || older.aliasName,
  }
}

export function rebuildQuality(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: ProductAlias[],
  extras: Partial<DataQualityReport> = {},
): DataQualityReport {
  const aliased = applyAliases(records, aliases)
  const meituan = validateMeituanRecords(aliased)
  const months = [...new Set(aliased.map((record) => record.month).filter(Boolean))]
  const adMonths = new Set(adSpend.map((entry) => entry.month))
  const missingAdSpendMonths = months.filter((month) => !adMonths.has(month))
  const unmappedProducts = [
    ...new Set(
      aliased
        .filter((record) => record.aliasName === record.productName)
        .map((record) => record.productName)
        .filter(Boolean),
    ),
  ]
  const warnings: string[] = [...(extras.warnings ?? [])]
  if (meituan.anomalies.length) {
    warnings.push(`美团平衡公式异常 ${meituan.anomalies.length} 条 / Meituan balance issues: ${meituan.anomalies.length}`)
  }
  if (missingAdSpendMonths.length) {
    warnings.push(`缺少推广花费月份 / Missing ad spend: ${missingAdSpendMonths.join(', ')}`)
  }

  return {
    filesImported: extras.filesImported ?? 0,
    rowsRead: extras.rowsRead ?? records.length,
    blankRowsSkipped: extras.blankRowsSkipped ?? 0,
    instructionSheetsSkipped: extras.instructionSheetsSkipped ?? 0,
    duplicatesRemoved: extras.duplicatesRemoved ?? 0,
    refundUpdatesApplied: extras.refundUpdatesApplied ?? 0,
    longIdsPreserved: extras.longIdsPreserved ?? countLongIds(records),
    meituanChecked: meituan.checked,
    meituanAnomalies: meituan.anomalies,
    missingAdSpendMonths,
    unmappedProducts,
    warnings,
  }
}

function countLongIds(records: NormalizedRecord[]): number {
  return records.filter((record) =>
    [record.orderId, record.subOrderId, record.couponCode, record.couponId, record.redemptionId].some(
      (value) => value.replace(/\D/g, '').length >= 15,
    ),
  ).length
}

export function mergeAdSpend(existing: AdSpendEntry[], incoming: AdSpendEntry[]): AdSpendEntry[] {
  const map = new Map<string, AdSpendEntry>()
  for (const entry of [...existing, ...incoming]) {
    map.set(`${entry.platform}|${entry.channel}|${entry.month}`, entry)
  }
  return [...map.values()]
}

export function sumMoney(values: number[]): number {
  return round2(values.reduce((total, value) => total + value, 0))
}
