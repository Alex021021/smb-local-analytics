import type {
  AdSpendEntry,
  AnalyticsResult,
  KpiSnapshot,
  MonthlyPoint,
  NormalizedRecord,
  Platform,
  PlatformPnL,
  ProductAlias,
  SkuStat,
} from '../types'
import { applyAliases } from './aliases'
import { previousMonth } from './dates'
import { round2, safeDiv } from './money'

export interface AnalyticsFilter {
  month?: string
  platform?: Platform | 'all'
}

function inFilter(record: NormalizedRecord, filter: AnalyticsFilter): boolean {
  if (filter.month && filter.month !== 'all' && record.month !== filter.month) return false
  if (filter.platform && filter.platform !== 'all' && record.platform !== filter.platform) return false
  return true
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

export function computeAnalytics(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: ProductAlias[],
  filter: AnalyticsFilter = {},
): AnalyticsResult {
  const aliased = applyAliases(records, aliases).filter((record) => inFilter(record, filter))
  const months = [...new Set(applyAliases(records, aliases).map((record) => record.month).filter(Boolean))].sort()
  const kpis = emptyKpis()
  const platformMap = new Map<Platform, KpiSnapshot>()
  const monthlyMap = new Map<string, MonthlyPoint>()
  const skuMap = new Map<string, SkuStat>()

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

  const filteredAdSpend = adSpend.filter((entry) => {
    if (filter.month && filter.month !== 'all' && entry.month !== filter.month) return false
    if (filter.platform && filter.platform !== 'all' && entry.platform !== filter.platform) return false
    return true
  })
  for (const entry of filteredAdSpend) {
    kpis.adSpend += entry.amount
    const platformKpis = platformMap.get(entry.platform) ?? emptyKpis()
    platformKpis.adSpend += entry.amount
    platformMap.set(entry.platform, platformKpis)
    const point = monthlyMap.get(entry.month)
    if (point) point.adSpend += entry.amount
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
  )

  return {
    kpis: finalized,
    platforms: platforms.sort((a, b) => b.gmv - a.gmv),
    monthly,
    skus,
    decliningSkus: skus.filter((sku) => sku.declining),
    months,
  }
}

export function classifyAbc(skus: SkuStat[], months: string[], selectedMonth?: string): SkuStat[] {
  let cumulative = 0
  return skus.map((sku) => {
    const before = cumulative
    cumulative += sku.share
    const abc: SkuStat['abc'] = before < 0.7 - 1e-9 ? 'A' : before < 0.9 - 1e-9 ? 'B' : 'C'
    const monthly = sku.monthly
    const currentMonth = selectedMonth && selectedMonth !== 'all' ? selectedMonth : months[months.length - 1]
    const prev = currentMonth ? previousMonth(currentMonth) : ''
    const currentValue = monthly.find((item) => item.month === currentMonth)?.verifiedRevenue ?? 0
    const prevValue = monthly.find((item) => item.month === prev)?.verifiedRevenue ?? 0
    const momGrowth = prevValue ? (currentValue - prevValue) / prevValue : null
    const lastThree = months.slice(-3).map((month) => monthly.find((item) => item.month === month)?.verifiedRevenue ?? 0)
    const consecutiveDecline =
      lastThree.length >= 3 && lastThree[1] < lastThree[0] && lastThree[2] < lastThree[1]
    const momDrop = momGrowth != null && momGrowth < -0.2
    const declining = Boolean(momDrop || consecutiveDecline)
    const declineReason = momDrop
      ? `环比下降 ${(Math.abs(momGrowth ?? 0) * 100).toFixed(1)}%`
      : consecutiveDecline
        ? '连续两个月下滑'
        : ''
    return { ...sku, abc, momGrowth, declining, declineReason }
  })
}

export function compactSummary(result: AnalyticsResult, qualityNotes: string[]): Record<string, unknown> {
  return {
    kpis: result.kpis,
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
