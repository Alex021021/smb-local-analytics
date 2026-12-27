export type Lang = 'zh' | 'en'

export type Platform =
  | 'douyin'
  | 'meituan'
  | 'dianping'
  | 'xiaohongshu'
  | 'redemption'
  | 'adspend'
  | 'unknown'

export type RecordKind = 'sale' | 'redemption' | 'settlement' | 'adspend'

export type RecordStatus =
  | 'sold'
  | 'verified'
  | 'refunded'
  | 'cancelled'
  | 'pending'
  | 'unknown'

export type CanonicalField =
  | 'orderId'
  | 'subOrderId'
  | 'couponCode'
  | 'couponId'
  | 'redemptionId'
  | 'packageId'
  | 'productName'
  | 'skuName'
  | 'status'
  | 'originalPrice'
  | 'soldAmount'
  | 'paidAmount'
  | 'verifiedAmount'
  | 'netReceivable'
  | 'platformFee'
  | 'platformFeeRate'
  | 'creatorCommission'
  | 'extraCommission'
  | 'merchantPromo'
  | 'platformSubsidy'
  | 'merchantRefund'
  | 'soldAt'
  | 'verifiedAt'
  | 'city'
  | 'storeName'
  | 'channel'
  | 'creatorRole'
  | 'settlementStatus'
  | 'paymentStatus'
  | 'payoutAccount'
  | 'business'
  | 'businessType'
  | 'flowType'
  | 'adPlatform'
  | 'adMonth'
  | 'adAmount'

export type ColumnMapping = Partial<Record<CanonicalField, string>>

export interface RawRow {
  [header: string]: string
}

export interface ParsedSheet {
  fileName: string
  sheetName: string
  headers: string[]
  rows: RawRow[]
  skippedInstructionSheet: boolean
  skippedBlankRows: number
}

export interface NormalizedRecord {
  id: string
  sourceFile: string
  sheetName: string
  platform: Platform
  kind: RecordKind
  orderId: string
  subOrderId: string
  couponCode: string
  couponId: string
  redemptionId: string
  packageId: string
  productName: string
  skuName: string
  aliasName: string
  status: RecordStatus
  originalPrice: number
  soldAmount: number
  paidAmount: number
  verifiedAmount: number
  netReceivable: number
  platformFee: number
  creatorCommission: number
  extraCommission: number
  merchantPromo: number
  platformSubsidy: number
  merchantRefund: number
  soldAt: string
  verifiedAt: string
  month: string
  city: string
  storeName: string
  channel: string
  creatorRole: string
  settlementStatus: string
  paymentStatus: string
  flowType: string
  isMultiUse: boolean
  raw: RawRow
}

export interface AdSpendEntry {
  id: string
  platform: Platform
  channel: string
  month: string
  amount: number
  note: string
}

export interface ProductAlias {
  id: string
  canonical: string
  aliases: string[]
}

export interface MeituanBalanceIssue {
  recordId: string
  couponCode: string
  originalPrice: number
  reconstructed: number
  delta: number
}

export interface DataQualityReport {
  filesImported: number
  rowsRead: number
  blankRowsSkipped: number
  instructionSheetsSkipped: number
  duplicatesRemoved: number
  refundUpdatesApplied: number
  longIdsPreserved: number
  meituanChecked: number
  meituanAnomalies: MeituanBalanceIssue[]
  missingAdSpendMonths: string[]
  unmappedProducts: string[]
  warnings: string[]
}

export interface PlatformPnL {
  platform: Platform
  gmv: number
  verifiedRevenue: number
  netReceivable: number
  platformFees: number
  creatorCommissions: number
  adSpend: number
  refunds: number
  netContribution: number
  soldCount: number
  verifiedCount: number
  refundCount: number
  redemptionRate: number
  refundRate: number
  takeRate: number
  adSpendRatio: number
  roi: number
  roas: number
  aov: number
}

export interface MonthlyPoint {
  month: string
  gmv: number
  verifiedRevenue: number
  netReceivable: number
  adSpend: number
  netContribution: number
  soldCount: number
  verifiedCount: number
}

export interface TrendPoint {
  key: string
  gmv: number
  verifiedRevenue: number
  netReceivable: number
  adSpend: number
  netContribution: number
  soldCount: number
  verifiedCount: number
}

export interface KpiDelta {
  gmv: number | null
  verifiedRevenue: number | null
  netReceivable: number | null
  netContribution: number | null
  adSpend: number | null
  roas: number | null
  redemptionRate: number | null
  refundRate: number | null
  aov: number | null
}

export interface SkuStat {
  name: string
  gmv: number
  verifiedRevenue: number
  netReceivable: number
  soldCount: number
  verifiedCount: number
  share: number
  momGrowth: number | null
  abc: 'A' | 'B' | 'C'
  monthly: { month: string; verifiedRevenue: number; soldCount: number }[]
  declining: boolean
  declineReason: string
}

export interface KpiSnapshot {
  gmv: number
  verifiedRevenue: number
  netReceivable: number
  platformFees: number
  creatorCommissions: number
  adSpend: number
  refunds: number
  netContribution: number
  soldCount: number
  verifiedCount: number
  refundCount: number
  redemptionRate: number
  refundRate: number
  takeRate: number
  adSpendRatio: number
  roi: number
  roas: number
  aov: number
}

export interface AnalyticsResult {
  kpis: KpiSnapshot
  platforms: PlatformPnL[]
  monthly: MonthlyPoint[]
  trend: TrendPoint[]
  trendGranularity: 'day' | 'month'
  skus: SkuStat[]
  decliningSkus: SkuStat[]
  months: string[]
  baselineKpis: KpiSnapshot | null
  deltas: KpiDelta
}

export interface Competitor {
  id: string
  name: string
  platform: Platform
  distanceM: number
  category: string
  notes: string
}

export type PromoTypeTag = '满减' | '新客' | '限时' | '买赠' | '直播'

export interface CompetitorObservation {
  id: string
  competitorId: string
  date: string
  dealName: string
  originalPrice: number
  groupBuyPrice: number
  discountPct: number
  soldCount: number
  rating: number
  reviewCount: number
  promos: string
  source: 'manual' | 'screenshot'
  packageContents?: string
  promoTypes?: PromoTypeTag[]
  unobservedFields?: string[]
}

export interface MappingCacheEntry {
  platform: Platform
  headerHash: string
  mapping: ColumnMapping
  centsToYuan: boolean
  updatedAt: string
}

export interface AppSettings {
  lang: Lang
  apiKey: string
  allowPaidModels: boolean
  demoMode: boolean
}

export interface ImportDraft {
  fileName: string
  sheetName: string
  headers: string[]
  rows: RawRow[]
  platform: Platform
  mapping: ColumnMapping
  centsToYuan: boolean
  centsHint: boolean
  fromCache: boolean
  skippedBlankRows: number
  skippedInstructionSheet: boolean
}

export interface ConsultantReport {
  source: 'rules' | 'ai'
  model: string
  markdown: string
  createdAt: string
  datasetHash: string
}
