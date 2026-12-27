import { describe, expect, it } from 'vitest'
import { buildDemoDataset } from '../lib/demo'
import { rebuildQuality } from '../lib/clean'
import { computeAnalytics } from '../lib/analytics'

describe('demo dataset', () => {
  it('keeps a single Meituan formula anomaly and positive contribution', () => {
    const demo = buildDemoDataset()
    const quality = rebuildQuality(demo.records, demo.adSpend, demo.aliases)
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
    expect(quality.meituanAnomalies).toHaveLength(1)
    expect(analytics.kpis.gmv).toBeGreaterThan(0)
    expect(analytics.kpis.netContribution).toBeGreaterThan(0)
    expect(analytics.kpis.adSpendRatio).toBeLessThan(0.3)
    expect(demo.competitors).toHaveLength(3)
    expect(analytics.months).toEqual(['2026-10', '2026-11', '2026-12'])
  })
})
