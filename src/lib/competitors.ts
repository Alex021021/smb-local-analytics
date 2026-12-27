import type { AnalyticsResult, Competitor, CompetitorObservation, SkuStat } from '../types'
import { DEMO_STORE_PUBLIC } from './demo'
import { round2, safeDiv } from './money'

export const UNOBSERVED = '未观察到'

export type PriceBand = '引流款' | '主力款' | '利润款' | '高端款'
export type PromoType = '满减' | '新客' | '限时' | '买赠' | '直播'
export type PositioningQuadrant = '低价高评' | '高价高评' | '低价低评' | '高价低评'
export type LeadBadge = '领先' | '持平' | '落后'
export type EvidenceLayer = '观察' | '推断' | '启示'

export interface OurStorePublic {
  name: string
  rating: number | null
  reviewCount: number | null
  soldCount: number
  groupBuyPrice: number
  originalPrice: number
  dealName: string
  packageContents: string
  promos: string
}

export interface LatestDeal {
  competitorId: string
  name: string
  platform: Competitor['platform']
  distanceM: number
  category: string
  observation: CompetitorObservation | null
  discountDepth: number | null
  priceIndex: number | null
  priceBand: PriceBand | null
  promoTypes: PromoType[]
  salesMomentum: number | null
  ratingGap: number | null
  reviewGrowth: number | null
}

export interface PositioningPoint {
  id: string
  name: string
  isOwn: boolean
  price: number
  rating: number
  soldCount: number
  quadrant: PositioningQuadrant
}

export interface MatrixCell {
  display: string
  badge: LeadBadge | '本店'
  numeric: number | null
}

export interface ComparisonMatrix {
  rows: string[]
  columns: string[]
  cells: MatrixCell[][]
}

export interface OfferLadderRow {
  owner: string
  dealName: string
  packageContents: string
  originalPrice: number | null
  groupBuyPrice: number | null
  discountDepth: number | null
  promoTypes: PromoType[]
  matchedSku: string
}

export interface TimelinePoint {
  date: string
  [series: string]: string | number | null
}

export interface ChangeLogEntry {
  date: string
  competitor: string
  field: string
  from: string
  to: string
  delta: number | null
}

export interface EvidenceInsight {
  layer: EvidenceLayer
  text: string
}

export interface Battlecard {
  competitorId: string
  name: string
  strengths: EvidenceInsight[]
  weaknesses: EvidenceInsight[]
  ourAdvantages: EvidenceInsight[]
  counterMoves: EvidenceInsight[]
}

export interface CompetitorBrief {
  source: 'rules' | 'ai'
  biggestOpportunity: string
  biggestThreat: string
  quickWins: string[]
  strategicMoves: string[]
}

const PROMO_RULES: Array<{ type: PromoType; pattern: RegExp }> = [
  { type: '满减', pattern: /满减|满\d+|减\d+|立减/ },
  { type: '新客', pattern: /新客|新用户|首单|新人/ },
  { type: '限时', pattern: /限时|秒杀|早鸟|节日限定|圣诞|周末/ },
  { type: '买赠', pattern: /买赠|买二送一|第二杯|买一送|加赠|送一/ },
  { type: '直播', pattern: /直播/ },
]

export function discountDepth(originalPrice: number, groupBuyPrice: number): number | null {
  if (!originalPrice) return null
  return round2((originalPrice - groupBuyPrice) / originalPrice)
}

export function priceIndex(competitorPrice: number, ourPrice: number): number | null {
  if (!ourPrice) return null
  return round2(competitorPrice / ourPrice)
}

export function classifyPriceBand(price: number, aov: number): PriceBand {
  const anchor = aov > 0 ? aov : 40
  if (price <= anchor * 0.7) return '引流款'
  if (price <= anchor * 1.15) return '主力款'
  if (price <= anchor * 1.6) return '利润款'
  return '高端款'
}

export function parsePromoTypes(promos: string, extra: PromoType[] = []): PromoType[] {
  const found = new Set<PromoType>(extra)
  for (const rule of PROMO_RULES) {
    if (rule.pattern.test(promos)) found.add(rule.type)
  }
  return [...found]
}

export function latestObservation(
  observations: CompetitorObservation[],
  competitorId: string,
): CompetitorObservation | null {
  return (
    [...observations]
      .filter((item) => item.competitorId === competitorId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0] ?? null
  )
}

export function previousObservation(
  observations: CompetitorObservation[],
  competitorId: string,
): CompetitorObservation | null {
  const dated = [...observations]
    .filter((item) => item.competitorId === competitorId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
  return dated[1] ?? null
}

export function salesMomentum(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null
  return current - previous
}

export function ratingGap(competitorRating: number | null, ourRating: number | null): number | null {
  if (competitorRating == null || ourRating == null) return null
  return round2(competitorRating - ourRating)
}

export function reviewGrowth(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null
  return current - previous
}

export function positioningQuadrant(
  price: number,
  rating: number,
  priceMid: number,
  ratingMid: number,
): PositioningQuadrant {
  const lowPrice = price <= priceMid
  const highRating = rating >= ratingMid
  if (lowPrice && highRating) return '低价高评'
  if (!lowPrice && highRating) return '高价高评'
  if (lowPrice && !highRating) return '低价低评'
  return '高价低评'
}

export function closestSku(skus: SkuStat[], price: number): SkuStat | null {
  if (!skus.length) return null
  return [...skus].sort((a, b) => {
    const aPrice = safeDiv(a.gmv, a.soldCount)
    const bPrice = safeDiv(b.gmv, b.soldCount)
    return Math.abs(aPrice - price) - Math.abs(bPrice - price)
  })[0] ?? null
}

export function buildOurStorePublic(
  analytics: AnalyticsResult,
  stored?: Partial<OurStorePublic> | null,
  demo = false,
): OurStorePublic {
  const top = analytics.skus[0]
  const aov = analytics.kpis.aov
  return {
    name: stored?.name || (demo ? DEMO_STORE_PUBLIC.name : '本店'),
    rating: stored?.rating ?? (demo ? DEMO_STORE_PUBLIC.rating : null),
    reviewCount: stored?.reviewCount ?? (demo ? DEMO_STORE_PUBLIC.reviewCount : null),
    soldCount: stored?.soldCount ?? analytics.kpis.soldCount,
    groupBuyPrice: stored?.groupBuyPrice ?? (demo ? DEMO_STORE_PUBLIC.groupBuyPrice : top ? round2(safeDiv(top.gmv, top.soldCount) || aov) : aov),
    originalPrice: stored?.originalPrice ?? (demo ? DEMO_STORE_PUBLIC.originalPrice : round2((top ? safeDiv(top.gmv, top.soldCount) : aov) * 1.2)),
    dealName: stored?.dealName ?? (demo ? DEMO_STORE_PUBLIC.dealName : top?.name ?? '主力套餐'),
    packageContents: stored?.packageContents ?? (demo ? DEMO_STORE_PUBLIC.packageContents : top ? `${top.name} ×1` : UNOBSERVED),
    promos: stored?.promos ?? (demo ? DEMO_STORE_PUBLIC.promos : ''),
  }
}

function observedNumber(value: number, field: string, unobserved?: string[]): number | null {
  if (unobserved?.includes(field)) return null
  return Number.isFinite(value) ? value : null
}

export function enrichCompetitors(
  competitors: Competitor[],
  observations: CompetitorObservation[],
  our: OurStorePublic,
  aov: number,
): LatestDeal[] {
  return competitors.map((competitor) => {
    const observation = latestObservation(observations, competitor.id)
    const previous = previousObservation(observations, competitor.id)
    const original = observation ? observedNumber(observation.originalPrice, 'originalPrice', observation.unobservedFields) : null
    const groupBuy = observation ? observedNumber(observation.groupBuyPrice, 'groupBuyPrice', observation.unobservedFields) : null
    const sold = observation ? observedNumber(observation.soldCount, 'soldCount', observation.unobservedFields) : null
    const rating = observation ? observedNumber(observation.rating, 'rating', observation.unobservedFields) : null
    const reviews = observation ? observedNumber(observation.reviewCount, 'reviewCount', observation.unobservedFields) : null
    const prevSold = previous ? observedNumber(previous.soldCount, 'soldCount', previous.unobservedFields) : null
    const prevReviews = previous ? observedNumber(previous.reviewCount, 'reviewCount', previous.unobservedFields) : null
    const depth =
      observation?.discountPct && original
        ? round2(observation.discountPct / 100)
        : original != null && groupBuy != null
          ? discountDepth(original, groupBuy)
          : null
    return {
      competitorId: competitor.id,
      name: competitor.name,
      platform: competitor.platform,
      distanceM: competitor.distanceM,
      category: competitor.category,
      observation,
      discountDepth: depth,
      priceIndex: groupBuy != null ? priceIndex(groupBuy, our.groupBuyPrice || aov) : null,
      priceBand: groupBuy != null ? classifyPriceBand(groupBuy, aov) : null,
      promoTypes: observation
        ? parsePromoTypes(observation.promos, observation.promoTypes ?? [])
        : [],
      salesMomentum: salesMomentum(sold, prevSold),
      ratingGap: ratingGap(rating, our.rating),
      reviewGrowth: reviewGrowth(reviews, prevReviews),
    }
  })
}

export function buildPositioningPoints(our: OurStorePublic, deals: LatestDeal[]): PositioningPoint[] {
  const raw: Array<Omit<PositioningPoint, 'quadrant'>> = []
  if (our.rating != null && our.groupBuyPrice) {
    raw.push({
      id: 'own',
      name: our.name,
      isOwn: true,
      price: our.groupBuyPrice,
      rating: our.rating,
      soldCount: our.soldCount,
    })
  }
  for (const deal of deals) {
    if (!deal.observation) continue
    raw.push({
      id: deal.competitorId,
      name: deal.name,
      isOwn: false,
      price: deal.observation.groupBuyPrice,
      rating: deal.observation.rating,
      soldCount: deal.observation.soldCount,
    })
  }
  if (!raw.length) return []
  const prices = raw.map((item) => item.price).sort((a, b) => a - b)
  const ratings = raw.map((item) => item.rating).sort((a, b) => a - b)
  const priceMid = prices[Math.floor((prices.length - 1) / 2)] ?? 0
  const ratingMid = ratings[Math.floor((ratings.length - 1) / 2)] ?? 0
  return raw.map((item) => ({
    ...item,
    quadrant: positioningQuadrant(item.price, item.rating, priceMid, ratingMid),
  }))
}

function badgeHigherBetter(ours: number | null, theirs: number | null, tolerance = 0.03): LeadBadge {
  if (ours == null || theirs == null) return '持平'
  if (Math.abs(ours - theirs) <= Math.max(Math.abs(ours), Math.abs(theirs), 1) * tolerance) return '持平'
  return ours > theirs ? '领先' : '落后'
}

function badgeLowerBetter(ours: number | null, theirs: number | null, tolerance = 0.03): LeadBadge {
  if (ours == null || theirs == null) return '持平'
  if (Math.abs(ours - theirs) <= Math.max(Math.abs(ours), Math.abs(theirs), 1) * tolerance) return '持平'
  return ours < theirs ? '领先' : '落后'
}

export function buildComparisonMatrix(our: OurStorePublic, deals: LatestDeal[], aov: number): ComparisonMatrix {
  const rows = ['价格带', '折扣深度', '已售', '评分', '评价数', '促销类型', '距离']
  const columns = ['本店', ...deals.map((deal) => deal.name)]
  const ourDepth = discountDepth(our.originalPrice, our.groupBuyPrice)
  const ourBand = classifyPriceBand(our.groupBuyPrice, aov)
  const ourPromos = parsePromoTypes(our.promos)

  const ourCells: MatrixCell[] = [
    { display: `${ourBand} · ¥${our.groupBuyPrice.toFixed(2)}`, badge: '本店', numeric: our.groupBuyPrice },
    { display: ourDepth == null ? UNOBSERVED : `${(ourDepth * 100).toFixed(1)}%`, badge: '本店', numeric: ourDepth },
    { display: String(our.soldCount), badge: '本店', numeric: our.soldCount },
    { display: our.rating == null ? UNOBSERVED : our.rating.toFixed(1), badge: '本店', numeric: our.rating },
    { display: our.reviewCount == null ? UNOBSERVED : String(our.reviewCount), badge: '本店', numeric: our.reviewCount },
    { display: ourPromos.join('、') || UNOBSERVED, badge: '本店', numeric: ourPromos.length },
    { display: '0m', badge: '本店', numeric: 0 },
  ]

  const competitorCells = deals.map((deal) => {
    const obs = deal.observation
    return [
      {
        display: deal.priceBand ? `${deal.priceBand} · ${obs ? `¥${obs.groupBuyPrice.toFixed(2)}` : UNOBSERVED}` : UNOBSERVED,
        badge: badgeLowerBetter(our.groupBuyPrice, obs?.groupBuyPrice ?? null),
        numeric: obs?.groupBuyPrice ?? null,
      },
      {
        display: deal.discountDepth == null ? UNOBSERVED : `${(deal.discountDepth * 100).toFixed(1)}%`,
        badge: badgeHigherBetter(ourDepth, deal.discountDepth),
        numeric: deal.discountDepth,
      },
      {
        display: obs ? String(obs.soldCount) : UNOBSERVED,
        badge: badgeHigherBetter(our.soldCount, obs?.soldCount ?? null, 0.05),
        numeric: obs?.soldCount ?? null,
      },
      {
        display: obs ? obs.rating.toFixed(1) : UNOBSERVED,
        badge: badgeHigherBetter(our.rating, obs?.rating ?? null, 0.02),
        numeric: obs?.rating ?? null,
      },
      {
        display: obs ? String(obs.reviewCount) : UNOBSERVED,
        badge: badgeHigherBetter(our.reviewCount, obs?.reviewCount ?? null, 0.05),
        numeric: obs?.reviewCount ?? null,
      },
      {
        display: deal.promoTypes.join('、') || UNOBSERVED,
        badge: badgeHigherBetter(ourPromos.length, deal.promoTypes.length, 0),
        numeric: deal.promoTypes.length,
      },
      {
        display: `${deal.distanceM}m`,
        badge: '持平',
        numeric: deal.distanceM,
      },
    ] satisfies MatrixCell[]
  })

  const cells = rows.map((_, rowIndex) => [ourCells[rowIndex] as MatrixCell, ...competitorCells.map((col) => col[rowIndex] as MatrixCell)])
  return { rows, columns, cells }
}

export function buildOfferLadder(our: OurStorePublic, deals: LatestDeal[], skus: SkuStat[]): OfferLadderRow[] {
  const ourSku = closestSku(skus, our.groupBuyPrice)
  const rows: OfferLadderRow[] = [
    {
      owner: our.name,
      dealName: our.dealName,
      packageContents: our.packageContents,
      originalPrice: our.originalPrice,
      groupBuyPrice: our.groupBuyPrice,
      discountDepth: discountDepth(our.originalPrice, our.groupBuyPrice),
      promoTypes: parsePromoTypes(our.promos),
      matchedSku: ourSku?.name ?? our.dealName,
    },
  ]
  for (const deal of deals) {
    const obs = deal.observation
    const matched = obs ? closestSku(skus, obs.groupBuyPrice) : null
    rows.push({
      owner: deal.name,
      dealName: obs?.dealName ?? UNOBSERVED,
      packageContents: obs?.packageContents || UNOBSERVED,
      originalPrice: obs?.originalPrice ?? null,
      groupBuyPrice: obs?.groupBuyPrice ?? null,
      discountDepth: deal.discountDepth,
      promoTypes: deal.promoTypes,
      matchedSku: matched?.name ?? UNOBSERVED,
    })
  }
  return rows
}

export function buildSnapshotTimeline(
  competitors: Competitor[],
  observations: CompetitorObservation[],
): { price: TimelinePoint[]; sold: TimelinePoint[] } {
  const dates = [...new Set(observations.map((item) => item.date))].sort()
  const price: TimelinePoint[] = dates.map((date) => {
    const point: TimelinePoint = { date }
    for (const competitor of competitors) {
      const match = observations
        .filter((item) => item.competitorId === competitor.id && item.date <= date)
        .sort((a, b) => b.date.localeCompare(a.date))[0]
      point[competitor.name] = match ? match.groupBuyPrice : null
    }
    return point
  })
  const sold: TimelinePoint[] = dates.map((date) => {
    const point: TimelinePoint = { date }
    for (const competitor of competitors) {
      const match = observations
        .filter((item) => item.competitorId === competitor.id && item.date <= date)
        .sort((a, b) => b.date.localeCompare(a.date))[0]
      point[competitor.name] = match ? match.soldCount : null
    }
    return point
  })
  return { price, sold }
}

export function buildChangeLog(
  competitors: Competitor[],
  observations: CompetitorObservation[],
): ChangeLogEntry[] {
  const entries: ChangeLogEntry[] = []
  for (const competitor of competitors) {
    const dated = [...observations]
      .filter((item) => item.competitorId === competitor.id)
      .sort((a, b) => a.date.localeCompare(b.date))
    for (let i = 1; i < dated.length; i += 1) {
      const prev = dated[i - 1] as CompetitorObservation
      const next = dated[i] as CompetitorObservation
      const fields: Array<[string, number | string, number | string]> = [
        ['团购价', prev.groupBuyPrice, next.groupBuyPrice],
        ['已售', prev.soldCount, next.soldCount],
        ['评分', prev.rating, next.rating],
        ['评价数', prev.reviewCount, next.reviewCount],
        ['套餐', prev.dealName, next.dealName],
        ['促销', prev.promos, next.promos],
      ]
      for (const [field, from, to] of fields) {
        if (from === to) continue
        const delta = typeof from === 'number' && typeof to === 'number' ? to - from : null
        entries.push({
          date: next.date,
          competitor: competitor.name,
          field,
          from: String(from),
          to: String(to),
          delta,
        })
      }
    }
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date))
}

export function buildBattlecards(our: OurStorePublic, deals: LatestDeal[]): Battlecard[] {
  return deals.map((deal) => {
    const obs = deal.observation
    const strengths: EvidenceInsight[] = []
    const weaknesses: EvidenceInsight[] = []
    const ourAdvantages: EvidenceInsight[] = []
    const counterMoves: EvidenceInsight[] = []

    if (!obs) {
      strengths.push({ layer: '观察', text: `${deal.name} 尚无观察快照，公开套餐未记录。` })
      return { competitorId: deal.competitorId, name: deal.name, strengths, weaknesses, ourAdvantages, counterMoves }
    }

    strengths.push({
      layer: '观察',
      text: `${obs.date} 观察到套餐「${obs.dealName}」团购价 ¥${obs.groupBuyPrice.toFixed(2)}，已售 ${obs.soldCount}，评分 ${obs.rating.toFixed(1)}。`,
    })
    if (deal.discountDepth != null && deal.discountDepth >= 0.4) {
      strengths.push({
        layer: '观察',
        text: `折扣深度 ${(deal.discountDepth * 100).toFixed(1)}%，促销标签 ${deal.promoTypes.join('、') || UNOBSERVED}。`,
      })
    }
    if (deal.salesMomentum != null && deal.salesMomentum > 0) {
      strengths.push({
        layer: '推断',
        text: `相邻快照已售增加 ${deal.salesMomentum}，公开销量动能向上。此为推断，不是对方内部目标。`,
      })
    }
    if (deal.priceIndex != null && deal.priceIndex < 0.95) {
      weaknesses.push({
        layer: '推断',
        text: `价格指数 ${deal.priceIndex.toFixed(2)}，团购价低于本店匹配价。可能压缩其单均贡献，但动机未观察到。`,
      })
    }
    if (deal.ratingGap != null && deal.ratingGap < 0) {
      weaknesses.push({
        layer: '观察',
        text: `评分差 ${deal.ratingGap.toFixed(2)}（竞品评分 − 本店评分），本店口碑公开分更高。`,
      })
      ourAdvantages.push({
        layer: '观察',
        text: `本店评分 ${our.rating?.toFixed(1) ?? UNOBSERVED}，高于 ${deal.name} 的 ${obs.rating.toFixed(1)}。`,
      })
    } else if (our.rating != null) {
      ourAdvantages.push({
        layer: '观察',
        text: `本店公开评分 ${our.rating.toFixed(1)}，评价数 ${our.reviewCount ?? UNOBSERVED}。`,
      })
    }
    if (deal.priceBand === '引流款') {
      counterMoves.push({
        layer: '启示',
        text: `对方主力观察价落在引流款。可做「招牌单品 + 加购烘焙」组合，而不是直接跟到 ¥${obs.groupBuyPrice.toFixed(2)}。`,
      })
    } else {
      counterMoves.push({
        layer: '启示',
        text: `对照本店匹配 SKU，优先加料/加时/双人分享等价值动作，避免无利润跟价。`,
      })
    }
    if (deal.promoTypes.includes('直播')) {
      counterMoves.push({
        layer: '启示',
        text: '观察到直播类促销。可准备周末短直播或到店核销赠饮，而不是同步深折。',
      })
    }
    if (!weaknesses.length) {
      weaknesses.push({
        layer: '推断',
        text: '当前快照未显示明显公开弱项。未观察到不等于对方没有短板。',
      })
    }
    return { competitorId: deal.competitorId, name: deal.name, strengths, weaknesses, ourAdvantages, counterMoves }
  })
}

export function buildRuleBasedCompetitorBrief(our: OurStorePublic, deals: LatestDeal[]): CompetitorBrief {
  const cheapest = [...deals]
    .filter((deal) => deal.observation)
    .sort((a, b) => (a.observation?.groupBuyPrice ?? 0) - (b.observation?.groupBuyPrice ?? 0))[0]
  const fastest = [...deals]
    .filter((deal) => (deal.salesMomentum ?? 0) > 0)
    .sort((a, b) => (b.salesMomentum ?? 0) - (a.salesMomentum ?? 0))[0]
  const ratingLead = deals.find((deal) => (deal.ratingGap ?? 0) < 0)
  return {
    source: 'rules',
    biggestOpportunity: ratingLead
      ? `本店评分高于 ${ratingLead.name}，可用高评分套餐做「品质不跟价」组合。`
      : `围绕本店「${our.dealName}」做加购组合，拉开与附近竞品的价值差。`,
    biggestThreat: fastest
      ? `${fastest.name} 公开已售动能 +${fastest.salesMomentum}，需观察其是否持续加推。`
      : cheapest
        ? `${cheapest.name} 团购价更低，存在引流款分流风险。`
        : '竞品快照不足，威胁尚无法量化。',
    quickWins: [
      '把对比矩阵中落后的评分/评价数字做成到店好评引导，而不是先降价。',
      cheapest
        ? `针对 ${cheapest.name} 的低价套餐，上架一份内容更完整的对照套餐并标明份量。`
        : '补齐至少两期竞品观察后再调整价格带。',
    ],
    strategicMoves: [
      '维持主力款价格带，用利润款承接节日与双人场景。',
      '每两周记录一次团购价、已售、评分，形成可核对的变更日志。',
    ],
  }
}

export function parseCompetitorBrief(raw: unknown): CompetitorBrief | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  if (typeof data.biggestOpportunity !== 'string' || typeof data.biggestThreat !== 'string') return null
  return {
    source: 'ai',
    biggestOpportunity: data.biggestOpportunity,
    biggestThreat: data.biggestThreat,
    quickWins: Array.isArray(data.quickWins) ? data.quickWins.map(String) : [],
    strategicMoves: Array.isArray(data.strategicMoves) ? data.strategicMoves.map(String) : [],
  }
}

export function parseVisionField(value: unknown): { text: string; missing: boolean } {
  if (value == null) return { text: UNOBSERVED, missing: true }
  const text = String(value).trim()
  if (!text || text === UNOBSERVED || text === 'null' || text === 'undefined') {
    return { text: UNOBSERVED, missing: true }
  }
  return { text, missing: false }
}

export function parseVisionNumber(value: unknown): { value: number; missing: boolean } {
  const parsed = parseVisionField(value)
  if (parsed.missing) return { value: 0, missing: true }
  const amount = Number(parsed.text)
  if (!Number.isFinite(amount)) return { value: 0, missing: true }
  return { value: amount, missing: false }
}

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
