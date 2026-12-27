import type { MeituanBalanceIssue, NormalizedRecord } from '../types'
import { round2 } from './money'

export function reconstructMeituanOriginal(record: Pick<
  NormalizedRecord,
  'soldAmount' | 'merchantPromo' | 'platformFee' | 'merchantRefund' | 'netReceivable'
>): number {
  return round2(
    record.soldAmount +
      record.merchantPromo +
      record.platformFee +
      record.merchantRefund +
      record.netReceivable,
  )
}

export function checkMeituanBalance(record: NormalizedRecord, tolerance = 0.05): MeituanBalanceIssue | null {
  if (record.platform !== 'meituan' && record.platform !== 'dianping') return null
  if (!record.originalPrice && !record.soldAmount) return null
  const reconstructed = reconstructMeituanOriginal(record)
  const delta = round2(record.originalPrice - reconstructed)
  if (Math.abs(delta) <= tolerance) return null
  return {
    recordId: record.id,
    couponCode: record.couponCode,
    originalPrice: record.originalPrice,
    reconstructed,
    delta,
  }
}

export function validateMeituanRecords(records: NormalizedRecord[]): {
  checked: number
  anomalies: MeituanBalanceIssue[]
} {
  const anomalies: MeituanBalanceIssue[] = []
  let checked = 0
  for (const record of records) {
    if (record.platform !== 'meituan' && record.platform !== 'dianping') continue
    if (record.kind !== 'settlement') continue
    checked += 1
    const issue = checkMeituanBalance(record)
    if (issue) anomalies.push(issue)
  }
  return { checked, anomalies }
}
