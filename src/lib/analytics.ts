import type {
  AdSpendEntry,
  AnalyticsResult,
  KpiDelta,
  KpiSnapshot,
  MonthlyPoint,
  NormalizedRecord,
  Platform,
  PlatformPnL,
  ProductAlias,
  SkuStat,
  TrendPoint,
} from '../types'
import { applyAliases } from './aliases'
import { dayKey, daysInMonth, monthKey, overlapDays, previousMonth } from './dates'
import { round2, safeDiv } from './money'
import { inDateRange, trendGranularity, type DateRange } from './period'

export interface AnalyticsFilter {
  month?: string
  platform?: Platform | 'all'
  startDate?: string
  endDate?: string
  baselineStart?: string
  baselineEnd?: string
}

function emptyKpis(): KpiSnapshot {
  return {
    gmv: 0,
    verifiedRevenue: 0,
    netReceivable: 0,
    platformFees: 0,
    creatorCommissions: 0,
    adSpend: 0,
    refunds: 0,
    netContribution: 0,
    soldCount: 0,
    verifiedCount: 0,
    refundCount: 0,
    redemptionRate: 0,
    refundRate: 0,
    takeRate: 0,
    adSpendRatio: 0,
    roi: 0,
    roas: 0,
    aov: 0,
  }
}

function emptyDeltas(): KpiDelta {
  return {
    gmv: null,
    verifiedRevenue: null,
    netReceivable: null,
    netContribution: null,
    adSpend: null,
    roas: null,
    redemptionRate: null,
    refundRate: null,
    aov: null,
  }
}

function finalizeKpis(kpis: KpiSnapshot): KpiSnapshot {
  const next = { ...kpis }
  next.gmv = round2(next.gmv)
  next.verifiedRevenue = round2(next.verifiedRevenue)
  next.netReceivable = round2(next.netReceivable)
  next.platformFees = round2(next.platformFees)
  next.creatorCommissions = round2(next.creatorCommissions)
  next.adSpend = round2(next.adSpend)
  next.refunds = round2(next.refunds)
  next.netContribution = round2(next.netReceivable - next.adSpend)
  next.redemptionRate = safeDiv(next.verifiedCount, next.soldCount)
  next.refundRate = safeDiv(next.refundCount, next.soldCount)
  next.takeRate = safeDiv(next.platformFees, next.gmv)
  next.adSpendRatio = safeDiv(next.adSpend, next.gmv)
  next.roi = safeDiv(next.netContribution, next.adSpend)
  next.roas = safeDiv(next.verifiedRevenue, next.adSpend)
  next.aov = safeDiv(next.gmv, next.soldCount)
  return next
}

function accumulate(kpis: KpiSnapshot, record: NormalizedRecord): void {
  const refunded = record.status === 'refunded' || record.status === 'cancelled'
  kpis.soldCount += 1
  kpis.gmv += record.soldAmount
  kpis.platformFees += record.platformFee
  kpis.creatorCommissions += record.creatorCommission + record.extraCommission
  if (record.status === 'verified') {
    kpis.verifiedCount += 1
    kpis.verifiedRevenue += record.verifiedAmount || record.soldAmount
    kpis.netReceivable += record.netReceivable || Math.max(0, (record.verifiedAmount || record.soldAmount) - record.platformFee - record.creatorCommission - record.extraCommission)
  }
  if (refunded) {
    kpis.refundCount += 1
    kpis.refunds += record.merchantRefund || record.soldAmount
  }
}

export function recordDay(record: NormalizedRecord): string {
  return dayKey(record.verifiedAt || record.soldAt || record.month)
}

function rangeFromFilter(filter: AnalyticsFilter): DateRange | null {
  if (filter.startDate && filter.endDate) return { start: filter.startDate, end: filter.endDate }
  return null
}

function inFilter(record: NormalizedRecord, filter: AnalyticsFilter): boolean {
  if (filter.month && filter.month !== 'all' && record.month !== filter.month) return false
  if (filter.platform && filter.platform !== 'all' && record.platform !== filter.platform) return false
  const range = rangeFromFilter(filter)
  if (range && !inDateRange(recordDay(record), range)) return false
  return true
}

function proratedAdAmount(entry: AdSpendEntry, filter: AnalyticsFilter): number {
  if (filter.month && filter.month !== 'all' && entry.month !== filter.month) return 0
  if (filter.platform && filter.platform !== 'all' && entry.platform !== filter.platform) return 0
  const range = rangeFromFilter(filter)
  if (!range) return entry.amount
  const overlap = overlapDays(entry.month, range.start, range.end)
  if (!overlap) return 0
  return round2(entry.amount * (overlap / daysInMonth(entry.month)))
}

function ratioChange(current: number, previous: number): number | null {
  if (!previous) return current ? 1 : null
  return (current - previous) / previous
}

export function computeKpiDeltas(current: KpiSnapshot, baseline: KpiSnapshot | null): KpiDelta {
  if (!baseline) return emptyDeltas()
  return {
    gmv: ratioChange(current.gmv, baseline.gmv),
    verifiedRevenue: ratioChange(current.verifiedRevenue, baseline.verifiedRevenue),
    netReceivable: ratioChange(current.netReceivable, baseline.netReceivable),
    netContribution: ratioChange(current.netContribution, baseline.netContribution),
    adSpend: ratioChange(current.adSpend, baseline.adSpend),
    roas: ratioChange(current.roas, baseline.roas),
    redemptionRate: ratioChange(current.redemptionRate, baseline.redemptionRate),
    refundRate: ratioChange(current.refundRate, baseline.refundRate),
    aov: ratioChange(current.aov, baseline.aov),
  }
}

function emptyTrend(key: string): TrendPoint {
  return {
    key,
    gmv: 0,
    verifiedRevenue: 0,
    netReceivable: 0,
    adSpend: 0,
    netContribution: 0,
    soldCount: 0,
    verifiedCount: 0,
  }
}

function finalizeTrend(point: TrendPoint): TrendPoint {
  return {
    ...point,
    gmv: round2(point.gmv),
    verifiedRevenue: round2(point.verifiedRevenue),
    netReceivable: round2(point.netReceivable),
    adSpend: round2(point.adSpend),
    netContribution: round2(point.netReceivable - point.adSpend),
  }
}

function computeSlice(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: ProductAlias[],
  filter: AnalyticsFilter,
  baselineSkuRevenue?: Map<string, number>,
): Omit<AnalyticsResult, 'baselineKpis' | 'deltas'> {
  const aliasedAll = applyAliases(records, aliases)
  const aliased = aliasedAll.filter((record) => inFilter(record, filter))
  const months = [...new Set(aliasedAll.map((record) => record.month).filter(Boolean))].sort()
  const kpis = emptyKpis()
  const platformMap = new Map<Platform, KpiSnapshot>()
  const monthlyMap = new Map<string, MonthlyPoint>()
  const skuMap = new Map<string, SkuStat>()
  const granularity = trendGranularity(rangeFromFilter(filter))
  const trendMap = new Map<string, TrendPoint>()

  for (const record of aliased) {
    accumulate(kpis, record)
    const platformKpis = platformMap.get(record.platform) ?? emptyKpis()
    accumulate(platformKpis, record)
    platformMap.set(record.platform, platformKpis)

    const month = record.month || '未知月份'
    const point = monthlyMap.get(month) ?? {
      month,
      gmv: 0,
      verifiedRevenue: 0,
      netReceivable: 0,
      adSpend: 0,
      netContribution: 0,
      soldCount: 0,
      verifiedCount: 0,
    }
    point.gmv += record.soldAmount
    point.soldCount += 1
    if (record.status === 'verified') {
      point.verifiedRevenue += record.verifiedAmount || record.soldAmount
      point.verifiedCount += 1
      point.netReceivable += record.netReceivable
    }
    monthlyMap.set(month, point)

    const trendKey = granularity === 'day' ? recordDay(record) || month : month
    const trendPoint = trendMap.get(trendKey) ?? emptyTrend(trendKey)
    trendPoint.gmv += record.soldAmount
    trendPoint.soldCount += 1
    if (record.status === 'verified') {
      trendPoint.verifiedRevenue += record.verifiedAmount || record.soldAmount
      trendPoint.verifiedCount += 1
      trendPoint.netReceivable += record.netReceivable
    }
    trendMap.set(trendKey, trendPoint)

    const skuName = record.aliasName || record.productName
    const sku = skuMap.get(skuName) ?? {
      name: skuName,
      gmv: 0,
      verifiedRevenue: 0,
      netReceivable: 0,
      soldCount: 0,
      verifiedCount: 0,
      share: 0,
      momGrowth: null,
      abc: 'C',
      monthly: [],
      declining: false,
      declineReason: '',
    }
    sku.gmv += record.soldAmount
    sku.soldCount += 1
    if (record.status === 'verified') {
      sku.verifiedRevenue += record.verifiedAmount || record.soldAmount
      sku.verifiedCount += 1
      sku.netReceivable += record.netReceivable
    }
    const skuMonth = sku.monthly.find((item) => item.month === month)
    if (skuMonth) {
      skuMonth.verifiedRevenue += record.status === 'verified' ? record.verifiedAmount || record.soldAmount : 0
      skuMonth.soldCount += 1
    } else {
      sku.monthly.push({
        month,
        verifiedRevenue: record.status === 'verified' ? record.verifiedAmount || record.soldAmount : 0,
        soldCount: 1,
      })
    }
    skuMap.set(skuName, sku)
  }

  for (const entry of adSpend) {
    const amount = proratedAdAmount(entry, filter)
    if (!amount) continue
    kpis.adSpend += amount
    const platformKpis = platformMap.get(entry.platform) ?? emptyKpis()
    platformKpis.adSpend += amount
    platformMap.set(entry.platform, platformKpis)
    const point = monthlyMap.get(entry.month)
    if (point) point.adSpend += amount
    if (granularity === 'month') {
      const trendPoint = trendMap.get(entry.month)
      if (trendPoint) trendPoint.adSpend += amount
    } else {
      const range = rangeFromFilter(filter)
      const days = [...trendMap.keys()].filter((key) => monthKey(key) === entry.month && (!range || inDateRange(key, range)))
      const share = days.length ? amount / days.length : 0
      for (const day of days) {
        const trendPoint = trendMap.get(day)
        if (trendPoint) trendPoint.adSpend += share
      }
    }
  }

  const finalized = finalizeKpis(kpis)
  const platforms: PlatformPnL[] = [...platformMap.entries()].map(([platform, snapshot]) => ({
    platform,
    ...finalizeKpis(snapshot),
  }))

  const monthly = [...monthlyMap.values()]
    .map((point) => ({
      ...point,
      gmv: round2(point.gmv),
      verifiedRevenue: round2(point.verifiedRevenue),
      netReceivable: round2(point.netReceivable),
      adSpend: round2(point.adSpend),
      netContribution: round2(point.netReceivable - point.adSpend),
    }))
    .sort((a, b) => a.month.localeCompare(b.month))

  const trend = [...trendMap.values()].map(finalizeTrend).sort((a, b) => a.key.localeCompare(b.key))

  const skuTotal = [...skuMap.values()].reduce((total, sku) => total + sku.verifiedRevenue, 0) || 1
  const skus = classifyAbc(
    [...skuMap.values()]
      .map((sku) => ({
        ...sku,
        gmv: round2(sku.gmv),
        verifiedRevenue: round2(sku.verifiedRevenue),
        netReceivable: round2(sku.netReceivable),
        share: sku.verifiedRevenue / skuTotal,
        monthly: sku.monthly.sort((a, b) => a.month.localeCompare(b.month)),
      }))
      .sort((a, b) => b.verifiedRevenue - a.verifiedRevenue),
    months,
    filter.month,
    baselineSkuRevenue,
  )

  return {
    kpis: finalized,
    platforms: platforms.sort((a, b) => b.gmv - a.gmv),
    monthly,
    trend,
    trendGranularity: granularity,
    skus,
    decliningSkus: skus.filter((sku) => sku.declining),
    months,
  }
}

export function computeAnalytics(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: ProductAlias[],
  filter: AnalyticsFilter = {},
): AnalyticsResult {
  const hasBaseline = Boolean(filter.baselineStart && filter.baselineEnd)
  let baselineSkuRevenue: Map<string, number> | undefined
  let baselineKpis: KpiSnapshot | null = null

  if (hasBaseline) {
    const baseline = computeSlice(records, adSpend, aliases, {
      platform: filter.platform,
      startDate: filter.baselineStart,
      endDate: filter.baselineEnd,
    })
    baselineKpis = baseline.kpis
    baselineSkuRevenue = new Map(baseline.skus.map((sku) => [sku.name, sku.verifiedRevenue]))
  }

  const current = computeSlice(records, adSpend, aliases, filter, baselineSkuRevenue)
  return {
    ...current,
    baselineKpis,
    deltas: computeKpiDeltas(current.kpis, baselineKpis),
  }
}

export function classifyAbc(
  skus: SkuStat[],
  months: string[],
  selectedMonth?: string,
  baselineSkuRevenue?: Map<string, number>,
): SkuStat[] {
  let cumulative = 0
  return skus.map((sku) => {
    const before = cumulative
    cumulative += sku.share
    const abc: SkuStat['abc'] = before < 0.7 - 1e-9 ? 'A' : before < 0.9 - 1e-9 ? 'B' : 'C'
    const monthly = sku.monthly
    let momGrowth: number | null = null
    if (baselineSkuRevenue) {
      const prevValue = baselineSkuRevenue.get(sku.name) ?? 0
      momGrowth = prevValue ? (sku.verifiedRevenue - prevValue) / prevValue : sku.verifiedRevenue ? 1 : null
    } else {
      const currentMonth = selectedMonth && selectedMonth !== 'all' ? selectedMonth : months[months.length - 1]
      const prev = currentMonth ? previousMonth(currentMonth) : ''
      const currentValue = monthly.find((item) => item.month === currentMonth)?.verifiedRevenue ?? 0
      const prevValue = monthly.find((item) => item.month === prev)?.verifiedRevenue ?? 0
      momGrowth = prevValue ? (currentValue - prevValue) / prevValue : null
    }
    const lastThree = months.slice(-3).map((month) => monthly.find((item) => item.month === month)?.verifiedRevenue ?? 0)
    const consecutiveDecline =
      lastThree.length >= 3 && lastThree[1] < lastThree[0] && lastThree[2] < lastThree[1]
    const momDrop = momGrowth != null && momGrowth < -0.2
    const declining = Boolean(momDrop || consecutiveDecline)
    const declineReason = momDrop
      ? `${baselineSkuRevenue ? '对比下降' : '环比下降'} ${(Math.abs(momGrowth ?? 0) * 100).toFixed(1)}%`
      : consecutiveDecline
        ? '连续两个月下滑'
        : ''
    return { ...sku, abc, momGrowth, declining, declineReason }
  })
}

export function compactSummary(
  result: AnalyticsResult,
  qualityNotes: string[],
  period?: { current?: string; baseline?: string; preset?: string },
): Record<string, unknown> {
  return {
    period,
    kpis: result.kpis,
    baselineKpis: result.baselineKpis,
    deltas: result.deltas,
    platforms: result.platforms.map((item) => ({
      platform: item.platform,
      gmv: item.gmv,
      verifiedRevenue: item.verifiedRevenue,
      netReceivable: item.netReceivable,
      adSpend: item.adSpend,
      netContribution: item.netContribution,
      redemptionRate: item.redemptionRate,
      refundRate: item.refundRate,
      takeRate: item.takeRate,
      roas: item.roas,
    })),
    monthly: result.monthly,
    trend: result.trend,
    topSkus: result.skus.slice(0, 8).map((sku) => ({
      name: sku.name,
      abc: sku.abc,
      verifiedRevenue: sku.verifiedRevenue,
      share: sku.share,
      momGrowth: sku.momGrowth,
      declining: sku.declining,
    })),
    decliningSkus: result.decliningSkus.map((sku) => sku.name),
    qualityNotes,
  }
}

export function filterRecordsByPeriod(
  records: NormalizedRecord[],
  startDate?: string,
  endDate?: string,
  platform?: Platform | 'all',
): NormalizedRecord[] {
  return records.filter((record) =>
    inFilter(record, { startDate, endDate, platform }),
  )
}
