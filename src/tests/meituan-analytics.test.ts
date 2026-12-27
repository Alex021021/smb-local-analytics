import { describe, expect, it } from 'vitest'
import { checkMeituanBalance, reconstructMeituanOriginal, validateMeituanRecords } from '../lib/meituan'
import { classifyAbc, computeAnalytics } from '../lib/analytics'
import type { NormalizedRecord, SkuStat } from '../types'

function meituanRecord(partial: Partial<NormalizedRecord> = {}): NormalizedRecord {
  return {
    id: 'm1',
    sourceFile: 'm.xlsx',
    sheetName: '收益',
    platform: 'meituan',
    kind: 'settlement',
    orderId: '',
    subOrderId: '',
    couponCode: 'MT1',
    couponId: '',
    redemptionId: '',
    packageId: '',
    productName: '周末双人下午茶',
    skuName: '',
    aliasName: '周末双人下午茶',
    status: 'verified',
    originalPrice: 120,
    soldAmount: 98,
    paidAmount: 98,
    verifiedAmount: 98,
    netReceivable: 86.16,
    platformFee: 7.84,
    creatorCommission: 0,
    extraCommission: 0,
    merchantPromo: 8,
    platformSubsidy: 0,
    merchantRefund: 0,
    soldAt: '2026-11-02',
    verifiedAt: '2026-11-03',
    month: '2026-11',
    city: '上海',
    storeName: '巷口',
    channel: '',
    creatorRole: '',
    settlementStatus: '已结算',
    paymentStatus: '已付款',
    flowType: '消费',
    isMultiUse: false,
    raw: {},
    ...partial,
  }
}

describe('Meituan balance and analytics', () => {
  it('validates 原价 = 售价 + 商家承担促销费 + 服务费 + 商家承担退款 + 商家应得', () => {
    const record = meituanRecord({ originalPrice: 200 })
    expect(reconstructMeituanOriginal(record)).toBe(200)
    expect(checkMeituanBalance(record)).toBeNull()
    const broken = meituanRecord({ originalPrice: 210 })
    expect(checkMeituanBalance(broken)?.delta).toBe(10)
    expect(validateMeituanRecords([record, broken]).anomalies).toHaveLength(1)
  })

  it('computes deterministic KPIs, ABC classes, and decline alerts', () => {
    const records: NormalizedRecord[] = [
      meituanRecord({ id: 'a', couponCode: 'A', productName: '燕麦拿铁', aliasName: '燕麦拿铁', month: '2026-10', verifiedAmount: 80, soldAmount: 80, netReceivable: 70 }),
      meituanRecord({ id: 'b', couponCode: 'B', productName: '燕麦拿铁', aliasName: '燕麦拿铁', month: '2026-11', verifiedAmount: 90, soldAmount: 90, netReceivable: 78 }),
      meituanRecord({ id: 'c', couponCode: 'C', productName: '手冲耶加雪菲', aliasName: '手冲耶加雪菲', month: '2026-10', verifiedAmount: 40, soldAmount: 40, netReceivable: 34 }),
      meituanRecord({ id: 'd', couponCode: 'D', productName: '手冲耶加雪菲', aliasName: '手冲耶加雪菲', month: '2026-11', verifiedAmount: 20, soldAmount: 20, netReceivable: 16 }),
    ]
    const result = computeAnalytics(records, [{ id: 'ad', platform: 'meituan', channel: '推广通', month: '2026-11', amount: 10, note: '' }], [])
    expect(result.kpis.gmv).toBe(230)
    expect(result.kpis.verifiedRevenue).toBe(230)
    expect(result.kpis.adSpend).toBe(10)
    expect(result.kpis.netContribution).toBe(result.kpis.netReceivable - 10)
    expect(result.skus[0]?.abc).toBe('A')
    const declining = result.skus.find((sku) => sku.name === '手冲耶加雪菲')
    expect(declining?.declining).toBe(true)

    const classified = classifyAbc(
      [
        { name: 'A', share: 0.7, monthly: [], gmv: 0, verifiedRevenue: 70, netReceivable: 0, soldCount: 0, verifiedCount: 0, momGrowth: null, abc: 'C', declining: false, declineReason: '' },
        { name: 'B', share: 0.2, monthly: [], gmv: 0, verifiedRevenue: 20, netReceivable: 0, soldCount: 0, verifiedCount: 0, momGrowth: null, abc: 'C', declining: false, declineReason: '' },
        { name: 'C', share: 0.1, monthly: [], gmv: 0, verifiedRevenue: 10, netReceivable: 0, soldCount: 0, verifiedCount: 0, momGrowth: null, abc: 'C', declining: false, declineReason: '' },
      ] as SkuStat[],
      ['2026-11'],
    )
    expect(classified.map((item) => item.abc)).toEqual(['A', 'B', 'C'])
  })
})
