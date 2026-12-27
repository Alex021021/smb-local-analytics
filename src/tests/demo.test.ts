import { describe, expect, it } from 'vitest'
import { buildDemoDataset, demoSpan } from '../lib/demo'
import { rebuildQuality } from '../lib/clean'
import { computeAnalytics } from '../lib/analytics'
import { resolvePreset } from '../lib/period'
import { dayKey } from '../lib/dates'

const NOW = new Date(2026, 11, 27)

describe('demo dataset', () => {
  it('keeps a single Meituan formula anomaly and positive contribution', () => {
    const demo = buildDemoDataset(NOW)
    const quality = rebuildQuality(demo.records, demo.adSpend, demo.aliases)
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
    expect(quality.meituanAnomalies).toHaveLength(1)
    expect(analytics.kpis.gmv).toBeGreaterThan(0)
    expect(analytics.kpis.netContribution).toBeGreaterThan(0)
    expect(analytics.kpis.adSpendRatio).toBeLessThan(0.3)
    expect(demo.competitors).toHaveLength(3)
    expect(analytics.months.length).toBeGreaterThanOrEqual(14)
  })

  it('covers yesterday, last week, last month, past 3/6 months, and last year', () => {
    const demo = buildDemoDataset(NOW)
    const span = demoSpan(NOW)
    expect(span.months.length).toBeGreaterThanOrEqual(14)
    const days = new Set(demo.records.map((record) => dayKey(record.verifiedAt || record.soldAt)))
    expect(days.has('2026-12-26')).toBe(true)
    expect(days.has('2026-12-20')).toBe(true)
    expect([...days].some((day) => day.startsWith('2026-11'))).toBe(true)
    expect([...days].some((day) => day.startsWith('2025-'))).toBe(true)

    for (const preset of ['yesterday', 'lastWeek', 'lastMonth', 'past3Months', 'past6Months', 'lastYear'] as const) {
      const period = resolvePreset(preset, NOW)
      const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases, {
        startDate: period.current.start,
        endDate: period.current.end,
      })
      expect(analytics.kpis.soldCount).toBeGreaterThan(0)
    }
  })
})
