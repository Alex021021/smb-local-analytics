import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { computeAnalytics } from '../lib/analytics'
import {
  buildComparisonMatrix,
  buildOurStorePublic,
  buildPositioningPoints,
  classifyPriceBand,
  discountDepth,
  enrichCompetitors,
  parsePromoTypes,
  positioningQuadrant,
  priceIndex,
} from '../lib/competitors'
import { deltaClass, deltaTone } from '../lib/delta'
import { buildDemoDataset } from '../lib/demo'
import { rebuildQuality } from '../lib/clean'
import { buildDiagnosisBundle } from '../lib/diagnosis'
import { diagnosisWorkbookBuffer } from '../lib/export'
import { buildDiagnosisWorkbookSheets } from '../lib/report'
import { buildStructuredRuleDiagnosis } from '../lib/consultant'
import { round2 } from '../lib/money'
import {
  buildFunnelDropoff,
  buildMarginWaterfall,
  decomposeRevenueVariance,
} from '../lib/variance'

describe('delta visual rule', () => {
  it('maps positive to green, negative to red, zero/missing to gray', () => {
    expect(deltaTone(1.2)).toBe('good')
    expect(deltaTone(-0.4)).toBe('bad')
    expect(deltaTone(0)).toBe('muted')
    expect(deltaTone(null)).toBe('muted')
    expect(deltaClass(3)).toBe('text-good')
    expect(deltaClass(-3)).toBe('text-bad')
    expect(deltaClass(0)).toBe('text-muted')
  })
})

describe('competitor deterministic metrics', () => {
  it('computes discount depth, price index, price band, promo tags, and quadrant', () => {
    expect(discountDepth(56, 29.9)).toBe(0.47)
    expect(priceIndex(29.9, 28)).toBe(1.07)
    expect(classifyPriceBand(22.8, 40)).toBe('引流款')
    expect(classifyPriceBand(36, 40)).toBe('主力款')
    expect(classifyPriceBand(52, 40)).toBe('利润款')
    expect(classifyPriceBand(80, 40)).toBe('高端款')
    expect(parsePromoTypes('双11直播券，新客满30减4，买二送一')).toEqual(
      expect.arrayContaining(['直播', '新客', '满减', '买赠']),
    )
    expect(positioningQuadrant(20, 4.8, 30, 4.5)).toBe('低价高评')
    expect(positioningQuadrant(40, 4.8, 30, 4.5)).toBe('高价高评')
    expect(positioningQuadrant(20, 4.2, 30, 4.5)).toBe('低价低评')
    expect(positioningQuadrant(40, 4.2, 30, 4.5)).toBe('高价低评')
  })

  it('builds demo positioning points and a comparison matrix with lead badges', () => {
    const demo = buildDemoDataset()
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
    const our = buildOurStorePublic(analytics, { rating: 4.8, reviewCount: 386 }, true)
    const deals = enrichCompetitors(demo.competitors, demo.observations, our, analytics.kpis.aov)
    expect(deals).toHaveLength(3)
    expect(deals.every((deal) => deal.discountDepth != null && deal.priceBand && deal.observation)).toBe(true)
    expect(deals.some((deal) => (deal.salesMomentum ?? 0) !== 0)).toBe(true)
    const points = buildPositioningPoints(our, deals)
    expect(points.some((point) => point.isOwn)).toBe(true)
    expect(points.length).toBeGreaterThanOrEqual(4)
    const matrix = buildComparisonMatrix(our, deals, analytics.kpis.aov)
    expect(matrix.rows).toEqual(['价格带', '折扣深度', '已售', '评分', '评价数', '促销类型', '距离'])
    expect(matrix.columns[0]).toBe('本店')
    expect(matrix.cells[0]?.[0]?.badge).toBe('本店')
    expect(['领先', '持平', '落后']).toContain(matrix.cells[2]?.[1]?.badge)
  })
})

describe('variance bridge and margin waterfall', () => {
  it('reconciles volume + price + mix exactly to R1 - R0', () => {
    const baseline = [
      { key: '拿铁', quantity: 10, revenue: 280 },
      { key: '蛋糕', quantity: 10, revenue: 320 },
    ]
    const current = [
      { key: '拿铁', quantity: 8, revenue: 240 },
      { key: '蛋糕', quantity: 16, revenue: 560 },
    ]
    const bridge = decomposeRevenueVariance(baseline, current, '2026-11', '2026-12')
    const driverSum = round2(bridge.drivers.reduce((sum, driver) => sum + driver.amount, 0))
    expect(bridge.baselineRevenue).toBe(600)
    expect(bridge.currentRevenue).toBe(800)
    expect(round2(bridge.baselineRevenue + driverSum)).toBe(bridge.currentRevenue)
    expect(bridge.reconciled).toBe(true)
    expect(round2(bridge.volumeEffect + bridge.priceEffect + bridge.mixEffect + bridge.residual)).toBe(200)
  })

  it('reconciles the contribution-margin waterfall to net contribution', () => {
    const demo = buildDemoDataset()
    const current = computeAnalytics(demo.records, demo.adSpend, demo.aliases, { month: '2026-12' })
    const baseline = computeAnalytics(demo.records, demo.adSpend, demo.aliases, { month: '2026-11' })
    const waterfall = buildMarginWaterfall(current.kpis, baseline.kpis)
    const deltaSum = waterfall.current.filter((step) => step.kind === 'delta').reduce((sum, step) => sum + step.amount, 0)
    expect(round2(current.kpis.gmv + deltaSum)).toBe(current.kpis.netContribution)
    expect(waterfall.reconciled).toBe(true)
    const funnel = buildFunnelDropoff(current.kpis)
    expect(funnel.stages).toHaveLength(3)
    expect(funnel.leakageAmount).toBeGreaterThanOrEqual(0)
  })

  it('builds a demo diagnosis bundle whose bridge reconciles', () => {
    const demo = buildDemoDataset()
    const quality = rebuildQuality(demo.records, demo.adSpend, demo.aliases)
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
    const bundle = buildDiagnosisBundle({
      records: demo.records,
      adSpend: demo.adSpend,
      aliases: demo.aliases,
      competitors: demo.competitors,
      observations: demo.observations,
      quality,
      analytics,
      month: 'all',
      platform: 'all',
      lang: 'zh',
      demoMode: true,
    })
    const driverSum = round2(bundle.bridge.drivers.reduce((sum, driver) => sum + driver.amount, 0))
    expect(round2(bundle.bridge.baselineRevenue + driverSum)).toBe(bundle.bridge.currentRevenue)
    expect(bundle.bridge.reconciled).toBe(true)
    expect(bundle.diagnosis.executiveSummary.situation).toBeTruthy()
    expect(bundle.diagnosis.nextPeriodFocus).toHaveLength(3)
    expect(bundle.diagnosis.actions.some((action) => action.quadrant === '立即执行')).toBe(true)
    expect(bundle.diagnosis.whatWorked.some((row) => /小红书|美团|大众点评|抖音/.test(row.title))).toBe(true)
    expect(bundle.diagnosis.needsImprovement.some((row) => row.title.includes('退款'))).toBe(true)
  })
})

describe('8-sheet diagnosis workbook', () => {
  it('writes the four original sheets plus the four consultant sheets', () => {
    const demo = buildDemoDataset()
    const quality = rebuildQuality(demo.records, demo.adSpend, demo.aliases)
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
    const bundle = buildDiagnosisBundle({
      records: demo.records,
      adSpend: demo.adSpend,
      aliases: demo.aliases,
      competitors: demo.competitors,
      observations: demo.observations,
      quality,
      analytics,
      month: 'all',
      platform: 'all',
      lang: 'zh',
      demoMode: true,
    })
    const diagnosis = buildStructuredRuleDiagnosis(analytics, quality, demo.competitors, demo.observations, 'zh')
    const sheets = buildDiagnosisWorkbookSheets(analytics, quality, diagnosis, 'zh', undefined, bundle)
    expect(sheets).toHaveLength(8)
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      '经营总览_KPI',
      '平台对账对比',
      '商品SKU明细',
      '诊断与优化行动',
      '差异桥_Variance Bridge',
      '利润瀑布_Margin Waterfall',
      '竞品对比矩阵_Competitor Matrix',
      '行动优先级_Action Matrix',
    ])
    const buffer = diagnosisWorkbookBuffer(analytics, quality, diagnosis, 'zh', undefined, bundle)
    const workbook = XLSX.read(buffer, { type: 'array' })
    expect(workbook.SheetNames).toHaveLength(8)
    expect(workbook.SheetNames).toContain('差异桥_Variance Bridge')
    expect(workbook.SheetNames).toContain('行动优先级_Action Matrix')
  })
})
