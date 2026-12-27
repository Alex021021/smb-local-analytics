import { describe, expect, it } from 'vitest'
import { detectPlatform, isInstructionSheet } from '../lib/detect'
import { DOUYIN_HEADERS, MEITUAN_HEADERS, REDEMPTION_HEADERS } from '../lib/presets'
import { headerHash } from '../lib/hash'

describe('platform detection', () => {
  it('detects Douyin sales headers', () => {
    const result = detectPlatform([...DOUYIN_HEADERS, '商品名称'])
    expect(result.platform).toBe('douyin')
    expect(result.score).toBeGreaterThan(0.8)
  })

  it('detects Meituan settlement headers', () => {
    const result = detectPlatform(MEITUAN_HEADERS)
    expect(result.platform).toBe('meituan')
  })

  it('detects redemption headers', () => {
    const result = detectPlatform(REDEMPTION_HEADERS)
    expect(result.platform).toBe('redemption')
  })

  it('detects Xiaohongshu flexible headers', () => {
    const result = detectPlatform(['订单号', '商品名称', '实付金额', '订单状态', '店铺名称'])
    expect(result.platform).toBe('xiaohongshu')
  })

  it('hashes headers independent of order', () => {
    expect(headerHash(['b', 'a'])).toBe(headerHash(['a', 'b']))
  })

  it('flags instruction sheets', () => {
    expect(isInstructionSheet('说明', [['填写说明']])).toBe(true)
  })
})
