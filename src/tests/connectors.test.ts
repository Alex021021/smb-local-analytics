import { describe, expect, it } from 'vitest'
import { rebuildQuality } from '../lib/clean'
import {
  applySyncedPayload,
  buildDemoApiPayload,
  corsGuidance,
  normalizeApiPayload,
} from '../lib/connectors'
import { buildDemoDataset } from '../lib/demo'

describe('API connector normalization, dedupe, and demo sync', () => {
  it('normalizes JSON and CSV payloads into the canonical record schema', () => {
    const json = normalizeApiPayload(
      {
        records: [
          {
            平台: '美团',
            券号: '8800000000000000001',
            套餐名称: '燕麦拿铁',
            售价: 28,
            原价: 32.2,
            服务费: 2.24,
            商家承担促销费: 1.68,
            商家应得: 24.08,
            消费时间: '2026-12-20 18:00:00',
            状态: '已核销',
          },
        ],
        adSpend: [{ 平台: '美团推广通', 月份: '2026-12', 推广花费: 120 }],
      },
      'meituan',
    )
    expect(json.records).toHaveLength(1)
    expect(json.records[0]?.platform).toBe('meituan')
    expect(json.records[0]?.couponCode).toBe('8800000000000000001')
    expect(json.records[0]?.status).toBe('verified')
    expect(json.records[0]?.soldAmount).toBe(28)
    expect(json.adSpend[0]?.amount).toBe(120)

    const csv = normalizeApiPayload(
      'platform,orderId,productName,soldAmount,status,verifiedAt\n抖音来客,6900000000000000001,黄油可颂,16,已核销,2026-12-21',
      'douyin',
    )
    expect(csv.records[0]?.platform).toBe('douyin')
    expect(csv.records[0]?.productName).toBe('黄油可颂')
    expect(csv.records[0]?.verifiedAmount).toBe(16)
  })

  it('deduplicates synced rows against existing coupon codes and rebuilds Meituan quality checks', () => {
    const demo = buildDemoDataset(new Date(2026, 11, 27))
    const existing = demo.records.find((record) => record.platform === 'meituan' && record.couponCode)
    expect(existing).toBeTruthy()
    const payload = normalizeApiPayload(
      {
        records: [
          {
            platform: existing?.platform,
            couponCode: existing?.couponCode,
            redemptionId: existing?.redemptionId,
            orderId: existing?.orderId,
            productName: existing?.productName,
            soldAmount: existing?.soldAmount,
            status: '已退款',
            verifiedAt: existing?.verifiedAt,
            soldAt: existing?.soldAt,
          },
          {
            platform: 'meituan',
            couponCode: '8899999999999990001',
            productName: '燕麦拿铁',
            soldAmount: 28,
            status: '已核销',
            verifiedAt: '2026-12-22 19:00:00',
            soldAt: '2026-12-22 12:00:00',
            platformFee: 2.24,
            merchantPromo: 1.68,
            netReceivable: 24.08,
          },
        ],
      },
      'meituan',
    )
    const applied = applySyncedPayload(demo.records, demo.adSpend, payload)
    expect(applied.recordsPulled).toBe(2)
    expect(applied.duplicatesRemoved).toBeGreaterThan(0)
    expect(applied.records.length).toBe(demo.records.length + 1)
    const quality = rebuildQuality(applied.records, applied.adSpend, demo.aliases, {
      duplicatesRemoved: applied.duplicatesRemoved,
    })
    expect(quality.meituanChecked).toBeGreaterThan(0)
  })

  it('builds a demo API payload that can refresh the cleaned dataset in one click', () => {
    const demo = buildDemoDataset(new Date(2026, 11, 27))
    const payload = buildDemoApiPayload('xiaohongshu', demo.records, new Date(2026, 11, 27))
    expect(payload.records.length).toBeGreaterThan(10)
    expect(payload.adSpend.length).toBe(1)
    const applied = applySyncedPayload(demo.records, demo.adSpend, payload)
    expect(applied.records.length).toBeGreaterThan(demo.records.length)
    expect(applied.duplicatesRemoved).toBeGreaterThan(0)
    const again = applySyncedPayload(applied.records, applied.adSpend, buildDemoApiPayload('xiaohongshu', applied.records, new Date(2026, 11, 27)))
    expect(again.records.length).toBe(applied.records.length)
    expect(again.duplicatesRemoved).toBeGreaterThan(0)
    expect(corsGuidance('zh')).toContain('CORS')
    expect(corsGuidance('en')).toContain('AppSecret')
  })
})
