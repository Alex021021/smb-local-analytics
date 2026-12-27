import { describe, expect, it } from 'vitest'
import { computeAnalytics, computeKpiDeltas } from '../lib/analytics'
import { buildDemoDataset } from '../lib/demo'
import {
  previousEqualRange,
  resolvePreset,
  yoyRange,
} from '../lib/period'

const NOW = new Date(2026, 11, 27)

describe('period presets and baseline comparison', () => {
  it('resolves yesterday against the day before yesterday', () => {
    const period = resolvePreset('yesterday', NOW)
    expect(period.current).toEqual({ start: '2026-12-26', end: '2026-12-26' })
    expect(period.baseline).toEqual({ start: '2026-12-25', end: '2026-12-25' })
    expect(period.compareMode).toBe('previous')
  })

  it('resolves last week, last month, past 3/6 months, last year, and all time', () => {
    expect(resolvePreset('lastWeek', NOW).current).toEqual({ start: '2026-12-20', end: '2026-12-26' })
    expect(resolvePreset('lastWeek', NOW).baseline).toEqual({ start: '2026-12-13', end: '2026-12-19' })
    expect(resolvePreset('lastMonth', NOW).current).toEqual({ start: '2026-11-01', end: '2026-11-30' })
    expect(resolvePreset('lastMonth', NOW).baseline).toEqual({ start: '2026-10-01', end: '2026-10-31' })
    expect(resolvePreset('past3Months', NOW).current.start).toBe('2026-09-28')
    expect(resolvePreset('past3Months', NOW).current.end).toBe('2026-12-27')
    expect(resolvePreset('past6Months', NOW).current.start).toBe('2026-06-28')
    expect(resolvePreset('lastYear', NOW).current).toEqual({ start: '2026-01-01', end: '2026-12-27' })
    expect(resolvePreset('lastYear', NOW).baseline).toEqual({ start: '2025-01-01', end: '2025-12-27' })
    expect(resolvePreset('lastYear', NOW).compareMode).toBe('yoy')
    expect(resolvePreset('all', NOW).baseline).toBeNull()
  })

  it('defaults a custom 14-day range to the immediately preceding 14 days, or YoY when requested', () => {
    const previous = previousEqualRange('2026-12-14', '2026-12-27')
    expect(previous).toEqual({ start: '2026-11-30', end: '2026-12-13' })
    const custom = resolvePreset('custom', NOW, {
      current: { start: '2026-12-14', end: '2026-12-27' },
    })
    expect(custom.baseline).toEqual(previous)
    const yoy = resolvePreset('custom', NOW, {
      current: { start: '2026-12-01', end: '2026-12-27' },
      compareMode: 'yoy',
    })
    expect(yoy.baseline).toEqual(yoyRange('2026-12-01', '2026-12-27'))
    expect(yoy.baseline).toEqual({ start: '2025-12-01', end: '2025-12-27' })
  })

  it('computes KPI deltas as current vs baseline and keeps demo coverage for every preset', () => {
    const demo = buildDemoDataset(NOW)
    const presets = ['yesterday', 'lastWeek', 'lastMonth', 'past3Months', 'past6Months', 'lastYear'] as const
    for (const preset of presets) {
      const period = resolvePreset(preset, NOW)
      const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases, {
        startDate: period.current.start,
        endDate: period.current.end,
        baselineStart: period.baseline?.start,
        baselineEnd: period.baseline?.end,
      })
      expect(analytics.kpis.soldCount).toBeGreaterThan(0)
      expect(analytics.kpis.gmv).toBeGreaterThan(0)
      expect(analytics.baselineKpis).not.toBeNull()
      expect(analytics.trend.length).toBeGreaterThan(0)
    }

    const lastMonth = resolvePreset('lastMonth', NOW)
    const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases, {
      startDate: lastMonth.current.start,
      endDate: lastMonth.current.end,
      baselineStart: lastMonth.baseline?.start,
      baselineEnd: lastMonth.baseline?.end,
    })
    const deltas = computeKpiDeltas(analytics.kpis, analytics.baselineKpis)
    expect(deltas.gmv).toBe(analytics.deltas.gmv)
    if (analytics.baselineKpis && analytics.baselineKpis.gmv) {
      expect(analytics.deltas.gmv).toBeCloseTo(
        (analytics.kpis.gmv - analytics.baselineKpis.gmv) / analytics.baselineKpis.gmv,
      )
    }
  })
})
