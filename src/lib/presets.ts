import type { CanonicalField, ColumnMapping, Platform } from '../types'
import { normalizeHeader } from './hash'

export const CANONICAL_FIELDS: CanonicalField[] = [
  'orderId',
  'subOrderId',
  'couponCode',
  'couponId',
  'redemptionId',
  'packageId',
  'productName',
  'skuName',
  'status',
  'originalPrice',
  'soldAmount',
  'paidAmount',
  'verifiedAmount',
  'netReceivable',
  'platformFee',
  'platformFeeRate',
  'creatorCommission',
  'extraCommission',
  'merchantPromo',
  'platformSubsidy',
  'merchantRefund',
  'soldAt',
  'verifiedAt',
  'city',
  'storeName',
  'channel',
  'creatorRole',
  'settlementStatus',
  'paymentStatus',
  'payoutAccount',
  'business',
  'businessType',
  'flowType',
  'adPlatform',
  'adMonth',
  'adAmount',
]

export const DOUYIN_HEADERS = [
  '所属订单ID',
  '子订单ID',
  '券码状态',
  '核销时间',
  '订单实收',
  '售卖金额',
  '商家货款出资补贴',
  '商品实付',
  '平台补贴',
  '软件服务费',
  '软件服务费率',
  '达人佣金',
  '增量宝佣金',
  '带货角色',
  '成交渠道',
]

export const MEITUAN_HEADERS = [
  '券号',
  '门店城市',
  '美团门店名称',
  '业务',
  '业务类型',
  '流水类型',
  '原价',
  '售价',
  '商家承担促销费',
  '服务费',
  '商家承担退款',
  '商家应得',
  '结算状态',
  '付款状态',
  '消费时间',
  '收款账号',
]

export const REDEMPTION_HEADERS = [
  '券码',
  '券ID',
  '核销记录ID',
  '套餐ID',
  '套餐名称',
  '售价(元)',
  '核销时间',
  '状态',
]

export const ADSPEND_HEADERS = ['平台', '月份', '推广花费']

export const XHS_HINT_HEADERS = [
  '订单号',
  '商品名称',
  '实付金额',
  '支付金额',
  '核销时间',
  '订单状态',
  '店铺名称',
]

export const PLATFORM_PRESETS: Record<
  Exclude<Platform, 'unknown' | 'dianping'>,
  { headers: string[]; mapping: ColumnMapping; threshold: number }
> = {
  douyin: {
    headers: DOUYIN_HEADERS,
    threshold: 0.55,
    mapping: {
      orderId: '所属订单ID',
      subOrderId: '子订单ID',
      status: '券码状态',
      verifiedAt: '核销时间',
      netReceivable: '订单实收',
      soldAmount: '售卖金额',
      merchantPromo: '商家货款出资补贴',
      paidAmount: '商品实付',
      platformSubsidy: '平台补贴',
      platformFee: '软件服务费',
      platformFeeRate: '软件服务费率',
      creatorCommission: '达人佣金',
      extraCommission: '增量宝佣金',
      creatorRole: '带货角色',
      channel: '成交渠道',
      productName: '商品名称',
      skuName: '商品规格',
      soldAt: '下单时间',
      couponCode: '券码',
    },
  },
  meituan: {
    headers: MEITUAN_HEADERS,
    threshold: 0.6,
    mapping: {
      couponCode: '券号',
      city: '门店城市',
      storeName: '美团门店名称',
      business: '业务',
      businessType: '业务类型',
      flowType: '流水类型',
      originalPrice: '原价',
      soldAmount: '售价',
      merchantPromo: '商家承担促销费',
      platformFee: '服务费',
      merchantRefund: '商家承担退款',
      netReceivable: '商家应得',
      settlementStatus: '结算状态',
      paymentStatus: '付款状态',
      verifiedAt: '消费时间',
      payoutAccount: '收款账号',
      productName: '项目名称',
      skuName: '套餐名称',
    },
  },
  redemption: {
    headers: REDEMPTION_HEADERS,
    threshold: 0.7,
    mapping: {
      couponCode: '券码',
      couponId: '券ID',
      redemptionId: '核销记录ID',
      packageId: '套餐ID',
      productName: '套餐名称',
      soldAmount: '售价(元)',
      verifiedAmount: '售价(元)',
      verifiedAt: '核销时间',
      status: '状态',
    },
  },
  xiaohongshu: {
    headers: XHS_HINT_HEADERS,
    threshold: 0.35,
    mapping: {
      orderId: '订单号',
      productName: '商品名称',
      paidAmount: '实付金额',
      soldAmount: '支付金额',
      verifiedAt: '核销时间',
      status: '订单状态',
      storeName: '店铺名称',
    },
  },
  adspend: {
    headers: ADSPEND_HEADERS,
    threshold: 0.66,
    mapping: {
      adPlatform: '平台',
      adMonth: '月份',
      adAmount: '推广花费',
    },
  },
}

const PRODUCT_HEADER_CANDIDATES = [
  '商品名称',
  '商品名',
  '套餐名称',
  '项目名称',
  '团购名称',
  'SKU名称',
  'sku名称',
  '商品标题',
  '笔记商品',
]

const SKU_HEADER_CANDIDATES = ['商品规格', '规格', 'SKU', 'sku', '套餐ID']

export function findHeader(headers: string[], candidates: string[]): string | undefined {
  const normalized = headers.map((header) => ({
    raw: header,
    key: normalizeHeader(header),
  }))
  for (const candidate of candidates) {
    const key = normalizeHeader(candidate)
    const exact = normalized.find((item) => item.key === key)
    if (exact) return exact.raw
  }
  for (const candidate of candidates) {
    const key = normalizeHeader(candidate)
    const partial = normalized.find((item) => item.key.includes(key) || key.includes(item.key))
    if (partial) return partial.raw
  }
  return undefined
}

export function resolvePresetMapping(platform: Platform, headers: string[]): ColumnMapping {
  const preset =
    platform === 'dianping'
      ? PLATFORM_PRESETS.meituan
      : platform === 'unknown'
        ? undefined
        : PLATFORM_PRESETS[platform]
  const mapping: ColumnMapping = {}
  if (preset) {
    for (const [field, header] of Object.entries(preset.mapping) as [CanonicalField, string][]) {
      const found = findHeader(headers, [header])
      if (found) mapping[field] = found
    }
  }
  if (!mapping.productName) {
    const product = findHeader(headers, PRODUCT_HEADER_CANDIDATES)
    if (product) mapping.productName = product
  }
  if (!mapping.skuName) {
    const sku = findHeader(headers, SKU_HEADER_CANDIDATES)
    if (sku) mapping.skuName = sku
  }
  if (!mapping.soldAt) {
    const soldAt = findHeader(headers, ['下单时间', '支付时间', '售卖时间', '订单时间'])
    if (soldAt) mapping.soldAt = soldAt
  }
  if (!mapping.couponCode) {
    const coupon = findHeader(headers, ['券码', '券号', '核销码'])
    if (coupon) mapping.couponCode = coupon
  }
  return mapping
}

export const FIELD_LABELS: Record<CanonicalField, { zh: string; en: string }> = {
  orderId: { zh: '订单ID', en: 'Order ID' },
  subOrderId: { zh: '子订单ID', en: 'Sub-order ID' },
  couponCode: { zh: '券码/券号', en: 'Coupon code' },
  couponId: { zh: '券ID', en: 'Coupon ID' },
  redemptionId: { zh: '核销记录ID', en: 'Redemption ID' },
  packageId: { zh: '套餐ID', en: 'Package ID' },
  productName: { zh: '商品/套餐名称', en: 'Product / package' },
  skuName: { zh: '规格/SKU', en: 'SKU' },
  status: { zh: '状态', en: 'Status' },
  originalPrice: { zh: '原价', en: 'Original price' },
  soldAmount: { zh: '售卖金额', en: 'Sold amount' },
  paidAmount: { zh: '实付金额', en: 'Paid amount' },
  verifiedAmount: { zh: '核销金额', en: 'Verified amount' },
  netReceivable: { zh: '商家实收/结算', en: 'Net receivable' },
  platformFee: { zh: '平台服务费', en: 'Platform fee' },
  platformFeeRate: { zh: '服务费率', en: 'Fee rate' },
  creatorCommission: { zh: '达人佣金', en: 'Creator commission' },
  extraCommission: { zh: '增量宝佣金', en: 'Extra commission' },
  merchantPromo: { zh: '商家促销/补贴', en: 'Merchant promo' },
  platformSubsidy: { zh: '平台补贴', en: 'Platform subsidy' },
  merchantRefund: { zh: '商家承担退款', en: 'Merchant refund' },
  soldAt: { zh: '售卖/下单时间', en: 'Sold at' },
  verifiedAt: { zh: '核销/消费时间', en: 'Verified at' },
  city: { zh: '城市', en: 'City' },
  storeName: { zh: '门店名称', en: 'Store name' },
  channel: { zh: '成交渠道', en: 'Channel' },
  creatorRole: { zh: '带货角色', en: 'Creator role' },
  settlementStatus: { zh: '结算状态', en: 'Settlement status' },
  paymentStatus: { zh: '付款状态', en: 'Payment status' },
  payoutAccount: { zh: '收款账号', en: 'Payout account' },
  business: { zh: '业务', en: 'Business' },
  businessType: { zh: '业务类型', en: 'Business type' },
  flowType: { zh: '流水类型', en: 'Flow type' },
  adPlatform: { zh: '推广平台', en: 'Ad platform' },
  adMonth: { zh: '推广月份', en: 'Ad month' },
  adAmount: { zh: '推广花费', en: 'Ad spend' },
}
