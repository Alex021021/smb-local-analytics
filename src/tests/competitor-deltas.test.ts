import { describe, expect, it } from 'vitest'
import { competitorObservationDeltas } from '../lib/competitors'
import { deltaTextClass, deltaTone } from '../lib/delta'
import { buildDemoDataset } from '../lib/demo'

const NOW = new Date(2026, 11, 27)

describe('competitor observation deltas', () => {
  it('compares each deal with the previous observation of the same competitor and package', () => {
    const demo = buildDemoDataset(NOW)
    const rows = competitorObservationDeltas(demo.observations, 30)
    const byDeal = new Map<string, typeof rows>()
    for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
      const key = `${row.competitorId}::${row.dealName}`
      byDeal.set(key, [...(byDeal.get(key) ?? []), row])
    }

    expect(byDeal.size).toBeGreaterThan(0)
    for (const group of byDeal.values()) {
      expect(group[0]?.priceDelta).toBeNull()
      for (let index = 1; index < group.length; index += 1) {
        const current = group[index]!
        const previous = group[index - 1]!
        expect(current.priceDelta).toBe(Number((current.groupBuyPrice - previous.groupBuyPrice).toFixed(2)))
        expect(current.soldDelta).toBe(current.soldCount - previous.soldCount)
        expect(current.reviewDelta).toBe(current.reviewCount - previous.reviewCount)
      }
    }

    expect(rows.every((row) => row.vsAov === Number((row.groupBuyPrice - 30).toFixed(2)))).toBe(true)
  })

  it('reuses delta.ts so increases stay green and decreases stay red', () => {
    expect(deltaTone(3)).toBe('good')
    expect(deltaTone(-3)).toBe('bad')
    expect(deltaTone(0)).toBe('muted')
    expect(deltaTextClass(12)).toBe('text-good')
    expect(deltaTextClass(-4)).toBe('text-bad')
    expect(deltaTextClass(null)).toBe('text-muted')
  })
})
