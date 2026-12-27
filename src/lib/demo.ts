import type {
  AdSpendEntry,
  Competitor,
  CompetitorObservation,
  NormalizedRecord,
  Platform,
  ProductAlias,
} from '../types'
import { addDays, monthKey } from './dates'
import { reconstructMeituanOriginal } from './meituan'
import { round2 } from './money'
import { todayIso } from './period'

const SHOP = '巷口烘焙研究所'
const CITY = '上海'

interface SkuSeed {
  name: string
  aliases: string[]
  price: number
  costRate: number
}

const SKUS: SkuSeed[] = [
  { name: '燕麦拿铁', aliases: ['燕麦拿铁', 'Oat Latte 燕麦拿铁', '巷口燕麦拿铁'], price: 28, costRate: 0.32 },
  { name: '手冲耶加雪菲', aliases: ['手冲耶加雪菲', '耶加雪菲手冲'], price: 36, costRate: 0.28 },
  { name: '黄油可颂', aliases: ['黄油可颂', '经典黄油可颂'], price: 16, costRate: 0.3 },
  { name: '巴斯克芝士蛋糕', aliases: ['巴斯克芝士蛋糕', '巴斯克蛋糕'], price: 32, costRate: 0.34 },
  { name: '周末双人下午茶', aliases: ['周末双人下午茶', '双人下午茶套餐'], price: 98, costRate: 0.38 },
  { name: '咖啡次卡·10次', aliases: ['咖啡次卡·10次', '10次咖啡卡'], price: 198, costRate: 0.22 },
]

function mulberry32(seed: number): () => number {
  let t = seed
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rand: () => number, items: T[]): T {
  return items[Math.floor(rand() * items.length)] as T
}

function longId(rand: () => number, prefix: string): string {
  let digits = prefix
  while (digits.length < 19) digits += Math.floor(rand() * 10).toString()
  return digits.slice(0, 19)
}

function stamp(day: string, rand: () => number): string {
  const hour = String(9 + Math.floor(rand() * 11)).padStart(2, '0')
  return `${day} ${hour}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`
}

function feeRate(platform: Platform): number {
  if (platform === 'douyin') return 0.06
  if (platform === 'xiaohongshu') return 0.05
  return 0.08
}

function weekday(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year ?? 2026, (month ?? 1) - 1, date ?? 1).getDay()
}

export function demoSpan(now = new Date()): { start: string; end: string; months: string[] } {
  const end = todayIso(now)
  const start = `${now.getFullYear() - 1}-01-01`
  const months: string[] = []
  let cursor = start.slice(0, 7)
  const last = end.slice(0, 7)
  while (cursor <= last) {
    months.push(cursor)
    const [year, month] = cursor.split('-').map(Number)
    const next = month === 12 ? `${(year ?? 0) + 1}-01` : `${year}-${String((month ?? 1) + 1).padStart(2, '0')}`
    cursor = next
  }
  return { start, end, months }
}

export function buildDemoDataset(now = new Date()): {
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
  aliases: ProductAlias[]
  competitors: Competitor[]
  observations: CompetitorObservation[]
} {
  const rand = mulberry32(20261227)
  const records: NormalizedRecord[] = []
  let seq = 0
  const span = demoSpan(now)
  const recentCut = addDays(span.end, -40)

  let day = span.start
  while (day <= span.end) {
    const weekend = weekday(day) === 0 || weekday(day) === 6
    const seasonal = day >= recentCut ? 1.15 : day.slice(0, 4) === String(now.getFullYear() - 1) ? 0.82 : 1
    const count = Math.max(2, Math.round((weekend ? 5 : 3) * seasonal + rand() * 2))
    for (let i = 0; i < count; i += 1) {
      seq += 1
      const sku = pick(rand, SKUS)
      const platform = pick(rand, ['meituan', 'dianping', 'douyin', 'xiaohongshu'] as Platform[])
      const soldAt = stamp(day, rand)
      let verified = rand() > 0.18
      if (sku.name === '手冲耶加雪菲' && day >= recentCut && verified && rand() > 0.42) verified = false
      const refunded = !verified && rand() > 0.55
      const status = refunded ? 'refunded' : verified ? 'verified' : 'sold'
      const soldAmount = sku.price
      const platformFee = round2(soldAmount * feeRate(platform))
      const creatorCommission = platform === 'douyin' && rand() > 0.45 ? round2(soldAmount * 0.08) : 0
      const extraCommission = platform === 'douyin' && rand() > 0.8 ? round2(soldAmount * 0.02) : 0
      const merchantPromo = platform === 'meituan' || platform === 'dianping' ? round2(soldAmount * 0.06) : 0
      const merchantRefund = status === 'refunded' ? soldAmount : 0
      const netReceivable =
        status === 'verified'
          ? round2(soldAmount - platformFee - creatorCommission - extraCommission - merchantPromo)
          : 0
      const reconstructedOriginal =
        platform === 'meituan' || platform === 'dianping'
          ? round2(soldAmount + merchantPromo + platformFee + merchantRefund + netReceivable)
          : round2(soldAmount * 1.15)

      const alias = pick(rand, sku.aliases)
      const verifiedAt = status === 'verified' ? stamp(day, rand) : ''
      const orderId = longId(rand, platform === 'douyin' ? '69' : '50')
      const coupon = longId(rand, '88')
      const month = monthKey(verifiedAt || soldAt)

      records.push({
        id: `demo-${seq}`,
        sourceFile: 'demo',
        sheetName: platform,
        platform,
        kind: platform === 'meituan' || platform === 'dianping' ? 'settlement' : 'sale',
        orderId,
        subOrderId: platform === 'douyin' ? longId(rand, '71') : '',
        couponCode: coupon,
        couponId: coupon.slice(0, 12),
        redemptionId: status === 'verified' ? longId(rand, '33') : '',
        packageId: `PKG-${sku.name}`,
        productName: alias,
        skuName: sku.name,
        aliasName: sku.name,
        status,
        originalPrice: reconstructedOriginal,
        soldAmount,
        paidAmount: soldAmount,
        verifiedAmount: status === 'verified' ? soldAmount : 0,
        netReceivable,
        platformFee: status === 'verified' || platform === 'douyin' ? platformFee : 0,
        creatorCommission,
        extraCommission,
        merchantPromo,
        platformSubsidy: platform === 'douyin' ? round2(soldAmount * 0.03) : 0,
        merchantRefund,
        soldAt,
        verifiedAt,
        month,
        city: CITY,
        storeName: SHOP,
        channel: platform === 'douyin' ? pick(rand, ['直播', '短视频', '团购页']) : '团购',
        creatorRole: creatorCommission ? '达人' : '商家自播',
        settlementStatus: status === 'verified' ? '已结算' : '未结算',
        paymentStatus: '已付款',
        flowType: status === 'refunded' ? '退款' : '消费',
        isMultiUse: sku.name.includes('次卡'),
        raw: {},
      })
    }
    day = addDays(day, 1)
  }

  for (const record of records) {
    if (record.platform === 'meituan' || record.platform === 'dianping') {
      record.originalPrice = reconstructMeituanOriginal(record)
    }
  }

  const anomaly = records.find((record) => record.platform === 'meituan' && record.status === 'verified')
  if (anomaly) {
    anomaly.originalPrice = round2(anomaly.originalPrice + 3.5)
  }

  const adSpend: AdSpendEntry[] = span.months.flatMap((month, index) => {
    const bump = month.endsWith('-11') ? 1.2 : month.endsWith('-12') ? 1.08 : 1
    return [
      { id: `ad-mt-${month}`, platform: 'meituan' as const, channel: '美团推广通', month, amount: round2((380 + (index % 5) * 18) * bump), note: 'demo' },
      { id: `ad-dy-${month}`, platform: 'douyin' as const, channel: '巨量本地推', month, amount: round2((500 + (index % 4) * 22) * bump), note: 'demo' },
      { id: `ad-xhs-${month}`, platform: 'xiaohongshu' as const, channel: '小红书聚光', month, amount: round2((240 + (index % 3) * 16) * bump), note: 'demo' },
    ]
  })

  const aliases: ProductAlias[] = SKUS.map((sku, index) => ({
    id: `alias-${index + 1}`,
    canonical: sku.name,
    aliases: sku.aliases,
  }))

  const competitors: Competitor[] = [
    { id: 'c1', name: '邻里咖啡工坊', platform: 'meituan', distanceM: 180, category: '咖啡', notes: '工作日套餐激进' },
    { id: 'c2', name: '麦香手作面包', platform: 'dianping', distanceM: 320, category: '烘焙', notes: '可颂价格带更低' },
    { id: 'c3', name: '夜航甜品实验室', platform: 'douyin', distanceM: 450, category: '甜品', notes: '直播间常做秒杀' },
  ]

  const observationDays = [
    addDays(span.end, -3),
    addDays(span.end, -18),
    addDays(span.end, -40),
    addDays(span.end, -75),
    addDays(span.end, -120),
    addDays(span.end, -200),
    addDays(span.end, -320),
    `${now.getFullYear() - 1}-03-12`,
    `${now.getFullYear() - 1}-07-08`,
  ].filter((item) => item >= span.start && item <= span.end)

  const observations: CompetitorObservation[] = observationDays.map((date, index) => {
    const competitor = competitors[index % competitors.length] as Competitor
    const price = competitor.id === 'c1' ? 26.9 + (index % 3) : competitor.id === 'c2' ? 27.9 : 32.9
    return {
      id: `o${index + 1}`,
      competitorId: competitor.id,
      date,
      dealName: competitor.id === 'c1' ? '生椰拿铁双杯' : competitor.id === 'c2' ? '可颂买二送一' : '巴斯克+美式',
      originalPrice: competitor.id === 'c1' ? 56 : competitor.id === 'c2' ? 48 : 62,
      groupBuyPrice: price,
      discountPct: round2((1 - price / (competitor.id === 'c1' ? 56 : competitor.id === 'c2' ? 48 : 62)) * 100),
      soldCount: 420 + index * 90,
      rating: 4.4 + (index % 3) * 0.1,
      reviewCount: 160 + index * 30,
      promos: index % 2 ? '节日限定' : '工作日套餐',
      source: 'manual',
    }
  })

  return { records, adSpend, aliases, competitors, observations }
}

export const DEMO_SHOP_NAME = SHOP
