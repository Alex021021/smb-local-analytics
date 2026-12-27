import type { AdSpendEntry, AnalyticsResult, KpiSnapshot, NormalizedRecord, Platform, ProductAlias, SkuStat } from '../types'
import { computeAnalytics } from './analytics'
import { previousMonth } from './dates'
import { round2, safeDiv } from './money'

export interface MixSlice {
  key: string
  quantity: number
  revenue: number
}

export interface VarianceDriver {
  name: string
  amount: number
  shareOfVariance: number
  cumulative: number
}

export interface VarianceBridge {
  baselineLabel: string
  currentLabel: string
  baselineRevenue: number
  currentRevenue: number
  volumeEffect: number
  priceEffect: number
  mixEffect: number
  drivers: VarianceDriver[]
  reconciled: boolean
  residual: number
}

export interface WaterfallStep {
  name: string
  amount: number
  kind: 'total' | 'delta'
}

export interface MarginWaterfall {
  baseline: WaterfallStep[]
  current: WaterfallStep[]
  currentNet: number
  baselineNet: number
  reconciled: boolean
}

export interface FunnelStage {
  name: string
  amount: number
  rateFromPrevious: number | null
}

export interface FunnelDropoff {
  stages: FunnelStage[]
  biggestLeakage: string
  leakageAmount: number
}

export interface EfficiencyPoint {
  platform: Platform
  name: string
  feeRate: number
  roas: number
  gmv: number
}

function slicesFromSkus(skus: SkuStat[]): MixSlice[] {
  return skus.map((sku) => ({
    key: sku.name,
    quantity: sku.soldCount,
    revenue: sku.gmv,
  }))
}

function indexSlices(slices: MixSlice[]): Map<string, MixSlice> {
  return new Map(slices.map((slice) => [slice.key, slice]))
}

export function decomposeRevenueVariance(
  baselineSlices: MixSlice[],
  currentSlices: MixSlice[],
  baselineLabel = '基准期',
  currentLabel = '本期',
): VarianceBridge {
  const keys = [...new Set([...baselineSlices, ...currentSlices].map((slice) => slice.key))]
  const baseMap = indexSlices(baselineSlices)
  const currMap = indexSlices(currentSlices)

  const q0 = baselineSlices.reduce((sum, slice) => sum + slice.quantity, 0)
  const q1 = currentSlices.reduce((sum, slice) => sum + slice.quantity, 0)
  const r0 = round2(baselineSlices.reduce((sum, slice) => sum + slice.revenue, 0))
  const r1 = round2(currentSlices.reduce((sum, slice) => sum + slice.revenue, 0))

  const price0 = (key: string): number => {
    const slice = baseMap.get(key)
    if (slice && slice.quantity) return slice.revenue / slice.quantity
    const current = currMap.get(key)
    if (current && current.quantity) return current.revenue / current.quantity
    return 0
  }
  const price1 = (key: string): number => {
    const slice = currMap.get(key)
    if (slice && slice.quantity) return slice.revenue / slice.quantity
    return price0(key)
  }
  const mix0 = (key: string): number => (q0 ? (baseMap.get(key)?.quantity ?? 0) / q0 : 0)
  const mix1 = (key: string): number => (q1 ? (currMap.get(key)?.quantity ?? 0) / q1 : 0)

  const p0Avg = q0 ? r0 / q0 : keys.reduce((sum, key) => sum + price0(key) * mix0(key), 0)
  const volumeEffect = round2((q1 - q0) * p0Avg)
  let mixEffect = 0
  let priceEffect = 0
  for (const key of keys) {
    mixEffect += p0Avg === 0 && q1 === 0 ? 0 : q1 * price0(key) * (mix1(key) - mix0(key))
    const qty = currMap.get(key)?.quantity ?? 0
    priceEffect += qty * (price1(key) - price0(key))
  }
  mixEffect = round2(mixEffect)
  priceEffect = round2(priceEffect)

  const reconstructed = round2(r0 + volumeEffect + priceEffect + mixEffect)
  const residual = round2(r1 - reconstructed)
  const totalVariance = r1 - r0
  const rawDrivers = [
    { name: '量效应', amount: volumeEffect },
    { name: '价效应', amount: priceEffect },
    { name: '结构效应', amount: mixEffect },
  ]
  if (Math.abs(residual) >= 0.01) {
    rawDrivers.push({ name: '四舍五入差额', amount: residual })
  }

  let cumulative = 0
  const drivers: VarianceDriver[] = rawDrivers.map((driver) => {
    cumulative = round2(cumulative + driver.amount)
    return {
      name: driver.name,
      amount: driver.amount,
      shareOfVariance: totalVariance ? driver.amount / totalVariance : 0,
      cumulative,
    }
  })

  return {
    baselineLabel,
    currentLabel,
    baselineRevenue: r0,
    currentRevenue: r1,
    volumeEffect,
    priceEffect,
    mixEffect,
    drivers,
    reconciled: Math.abs(round2(r0 + drivers.reduce((sum, driver) => sum + driver.amount, 0) - r1)) < 0.02,
    residual,
  }
}

export function revenueBridgeFromAnalytics(
  records: NormalizedRecord[],
  adSpend: AdSpendEntry[],
  aliases: ProductAlias[],
  months: string[],
  selectedMonth: string,
  platform: Platform | 'all',
): VarianceBridge {
  const currentMonth = selectedMonth !== 'all' ? selectedMonth : (months[months.length - 1] ?? '')
  const baselineMonth = currentMonth ? previousMonth(currentMonth) : ''
  const current = computeAnalytics(records, adSpend, aliases, { month: currentMonth || 'all', platform })
  const baseline = computeAnalytics(records, adSpend, aliases, { month: baselineMonth || 'all', platform })
  return decomposeRevenueVariance(
    slicesFromSkus(baseline.skus),
    slicesFromSkus(current.skus),
    baselineMonth || '基准期',
    currentMonth || '本期',
  )
}

function waterfallSteps(kpis: KpiSnapshot): WaterfallStep[] {
  const residual = round2(
    kpis.gmv - kpis.refunds - kpis.platformFees - kpis.creatorCommissions - kpis.adSpend - kpis.netContribution,
  )
  return [
    { name: '售卖 GMV', amount: kpis.gmv, kind: 'total' },
    { name: '退款', amount: -kpis.refunds, kind: 'delta' },
    { name: '核销与结算差额', amount: -residual, kind: 'delta' },
    { name: '平台服务费', amount: -kpis.platformFees, kind: 'delta' },
    { name: '达人佣金', amount: -kpis.creatorCommissions, kind: 'delta' },
    { name: '推广花费', amount: -kpis.adSpend, kind: 'delta' },
    { name: '净贡献', amount: kpis.netContribution, kind: 'total' },
  ]
}

export function buildMarginWaterfall(current: KpiSnapshot, baseline: KpiSnapshot): MarginWaterfall {
  const currentSteps = waterfallSteps(current)
  const baselineSteps = waterfallSteps(baseline)
  const currentSum = round2(
    current.gmv + currentSteps.filter((step) => step.kind === 'delta').reduce((sum, step) => sum + step.amount, 0),
  )
  const baselineSum = round2(
    baseline.gmv + baselineSteps.filter((step) => step.kind === 'delta').reduce((sum, step) => sum + step.amount, 0),
  )
  return {
    baseline: baselineSteps,
    current: currentSteps,
    currentNet: current.netContribution,
    baselineNet: baseline.netContribution,
    reconciled: Math.abs(currentSum - current.netContribution) < 0.05 && Math.abs(baselineSum - baseline.netContribution) < 0.05,
  }
}

export function buildFunnelDropoff(kpis: KpiSnapshot): FunnelDropoff {
  const stages: FunnelStage[] = [
    { name: '售卖 GMV', amount: kpis.gmv, rateFromPrevious: null },
    { name: '核销金额', amount: kpis.verifiedRevenue, rateFromPrevious: safeDiv(kpis.verifiedRevenue, kpis.gmv) },
    { name: '商家实收/结算', amount: kpis.netReceivable, rateFromPrevious: safeDiv(kpis.netReceivable, kpis.verifiedRevenue) },
  ]
  const drops = [
    { name: '售卖→核销', amount: round2(kpis.gmv - kpis.verifiedRevenue) },
    { name: '核销→实收', amount: round2(kpis.verifiedRevenue - kpis.netReceivable) },
  ]
  const biggest = [...drops].sort((a, b) => b.amount - a.amount)[0] ?? { name: '售卖→核销', amount: 0 }
  return { stages, biggestLeakage: biggest.name, leakageAmount: biggest.amount }
}

export function buildEfficiencyPoints(analytics: AnalyticsResult, langName: (platform: Platform) => string): EfficiencyPoint[] {
  return analytics.platforms.map((item) => ({
    platform: item.platform,
    name: langName(item.platform),
    feeRate: round2(item.adSpendRatio + item.takeRate),
    roas: round2(item.roas),
    gmv: item.gmv,
  }))
}

export function waterfallChartRows(steps: WaterfallStep[]): Array<{
  name: string
  base: number
  rise: number
  fall: number
  total: number
  amount: number
}> {
  let running = 0
  return steps.map((step) => {
    if (step.kind === 'total') {
      running = step.amount
      return { name: step.name, base: 0, rise: 0, fall: 0, total: step.amount, amount: step.amount }
    }
    const start = running
    running = round2(running + step.amount)
    if (step.amount >= 0) {
      return { name: step.name, base: start, rise: step.amount, fall: 0, total: 0, amount: step.amount }
    }
    return { name: step.name, base: running, rise: 0, fall: Math.abs(step.amount), total: 0, amount: step.amount }
  })
}

export function bridgeChartRows(bridge: VarianceBridge): Array<{
  name: string
  base: number
  rise: number
  fall: number
  total: number
  amount: number
}> {
  const steps: WaterfallStep[] = [
    { name: bridge.baselineLabel, amount: bridge.baselineRevenue, kind: 'total' },
    ...bridge.drivers.map((driver) => ({ name: driver.name, amount: driver.amount, kind: 'delta' as const })),
    { name: bridge.currentLabel, amount: bridge.currentRevenue, kind: 'total' },
  ]
  return waterfallChartRows(steps)
}
