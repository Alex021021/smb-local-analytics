import type { CompetitorObservation } from '../types'
import { round2 } from './money'

export interface CompetitorObservationDelta {
  id: string
  competitorId: string
  date: string
  dealName: string
  groupBuyPrice: number
  discountPct: number
  soldCount: number
  rating: number
  reviewCount: number
  priceDelta: number | null
  discountDelta: number | null
  soldDelta: number | null
  ratingDelta: number | null
  reviewDelta: number | null
  vsAov: number
}

function dealKey(item: CompetitorObservation): string {
  return `${item.competitorId}::${item.dealName}`
}

export function competitorObservationDeltas(
  observations: CompetitorObservation[],
  aov: number,
): CompetitorObservationDelta[] {
  const chronological = [...observations].sort(
    (left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
  )
  const previousByDeal = new Map<string, CompetitorObservation>()
  const byId = new Map<string, CompetitorObservationDelta>()

  for (const item of chronological) {
    const previous = previousByDeal.get(dealKey(item)) ?? null
    byId.set(item.id, {
      id: item.id,
      competitorId: item.competitorId,
      date: item.date,
      dealName: item.dealName,
      groupBuyPrice: item.groupBuyPrice,
      discountPct: item.discountPct,
      soldCount: item.soldCount,
      rating: item.rating,
      reviewCount: item.reviewCount,
      priceDelta: previous ? round2(item.groupBuyPrice - previous.groupBuyPrice) : null,
      discountDelta: previous ? round2(item.discountPct - previous.discountPct) : null,
      soldDelta: previous ? item.soldCount - previous.soldCount : null,
      ratingDelta: previous ? round2(item.rating - previous.rating) : null,
      reviewDelta: previous ? item.reviewCount - previous.reviewCount : null,
      vsAov: round2(item.groupBuyPrice - aov),
    })
    previousByDeal.set(dealKey(item), item)
  }

  return observations.map((item) => byId.get(item.id)!).filter(Boolean)
}
