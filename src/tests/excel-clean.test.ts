import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { parseWorkbook } from '../lib/excel'
import { detectPlatform } from '../lib/detect'
import { resolvePresetMapping } from '../lib/presets'
import { dedupeRecords, normalizeDraft } from '../lib/clean'
import { preserveId } from '../lib/ids'
import { centsToYuan, looksLikeCents } from '../lib/money'
import type { ImportDraft, NormalizedRecord } from '../types'

function workbookBuffer(sheets: { name: string; rows: Array<Array<string | number>> }[]): ArrayBuffer {
  const workbook = XLSX.utils.book_new()
  for (const sheet of sheets) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheet.rows), sheet.name)
  }
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

describe('excel cleaning', () => {
  it('skips Douyin 说明 sheets and blank rows', () => {
    const buffer = workbookBuffer([
      { name: '说明', rows: [['本表为说明'], ['请勿修改']] },
      {
        name: '售卖明细',
        rows: [
          [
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
            '商品名称',
          ],
          [
            '6912345678901234567',
            '7112345678901234567',
            '已核销',
            '2026-12-01 12:00:00',
            26.3,
            28,
            0,
            28,
            0,
            1.68,
            0.06,
            2.24,
            0,
            '达人',
            '短视频',
            '燕麦拿铁',
          ],
          ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        ],
      },
    ])
    const sheets = parseWorkbook(buffer, 'douyin.xlsx')
    expect(sheets[0]?.skippedInstructionSheet).toBe(true)
    expect(sheets[1]?.rows).toHaveLength(1)
    expect(sheets[1]?.skippedBlankRows).toBeGreaterThan(0)
    expect(detectPlatform(sheets[1]?.headers ?? [], '售卖明细').platform).toBe('douyin')
  })

  it('preserves long order IDs as strings', () => {
    const id = '6912345678901234567'
    expect(preserveId(id)).toBe(id)
    const buffer = workbookBuffer([
      {
        name: '售卖明细',
        rows: [
          ['所属订单ID', '子订单ID', '券码状态', '售卖金额', '商品名称'],
          [id, '7112345678901234567', '已核销', 28, '燕麦拿铁'],
        ],
      },
    ])
    const sheet = parseWorkbook(buffer, 'ids.xlsx')[0]
    expect(sheet?.rows[0]?.['所属订单ID']).toBe(id)
  })

  it('converts Xiaohongshu cents to yuan', () => {
    expect(centsToYuan(2800)).toBe(28)
    expect(looksLikeCents([2800, 3600, 1600, 9800])).toBe(true)
    const draft: ImportDraft = {
      fileName: 'xhs.xlsx',
      sheetName: 'orders',
      headers: ['订单号', '商品名称', '实付金额', '订单状态'],
      rows: [{ 订单号: 'x1', 商品名称: '巴斯克', 实付金额: '3200', 订单状态: '已核销' }],
      platform: 'xiaohongshu',
      mapping: resolvePresetMapping('xiaohongshu', ['订单号', '商品名称', '实付金额', '订单状态']),
      centsToYuan: true,
      centsHint: true,
      fromCache: false,
      skippedBlankRows: 0,
      skippedInstructionSheet: false,
    }
    const { records } = normalizeDraft(draft)
    expect(records[0]?.soldAmount).toBe(32)
  })

  it('deduplicates overlapping coupon records and applies refunds', () => {
    const base = {
      sourceFile: 'a.xlsx',
      sheetName: 's',
      platform: 'meituan',
      kind: 'settlement',
      orderId: '',
      subOrderId: '',
      couponId: '',
      redemptionId: '',
      packageId: '',
      productName: '黄油可颂',
      skuName: '',
      aliasName: '黄油可颂',
      originalPrice: 20,
      soldAmount: 16,
      paidAmount: 16,
      verifiedAmount: 16,
      netReceivable: 13,
      platformFee: 1.2,
      creatorCommission: 0,
      extraCommission: 0,
      merchantPromo: 1,
      platformSubsidy: 0,
      merchantRefund: 0,
      soldAt: '2026-12-01',
      verifiedAt: '2026-12-02',
      month: '2026-12',
      city: '上海',
      storeName: '巷口',
      channel: '',
      creatorRole: '',
      settlementStatus: '',
      paymentStatus: '',
      flowType: '消费',
      isMultiUse: false,
      raw: {},
    } as const

    const first: NormalizedRecord = { ...base, id: '1', couponCode: 'C1', status: 'verified' }
    const refund: NormalizedRecord = {
      ...base,
      id: '2',
      couponCode: 'C1',
      status: 'refunded',
      merchantRefund: 16,
      flowType: '退款',
    }
    const result = dedupeRecords([first, refund])
    expect(result.records).toHaveLength(1)
    expect(result.records[0]?.status).toBe('refunded')
    expect(result.duplicatesRemoved).toBe(1)
    expect(result.refundUpdatesApplied).toBe(1)
  })
})
