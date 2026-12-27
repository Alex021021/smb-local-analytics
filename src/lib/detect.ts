import type { Platform } from '../types'
import { normalizeHeader } from './hash'
import { PLATFORM_PRESETS } from './presets'

export interface DetectionResult {
  platform: Platform
  score: number
  hits: string[]
}

function scoreHeaders(headers: string[], expected: string[]): { score: number; hits: string[] } {
  const set = new Set(headers.map(normalizeHeader))
  const hits = expected.filter((header) => set.has(normalizeHeader(header)))
  return { score: expected.length ? hits.length / expected.length : 0, hits }
}

export function detectPlatform(headers: string[], sheetName = ''): DetectionResult {
  const sheet = sheetName.trim()
  if (sheet.includes('说明')) {
    return { platform: 'unknown', score: 0, hits: [] }
  }

  const ranked: DetectionResult[] = (
    Object.entries(PLATFORM_PRESETS) as [Exclude<Platform, 'unknown' | 'dianping'>, (typeof PLATFORM_PRESETS)['douyin']][]
  ).map(([platform, preset]) => {
    const { score, hits } = scoreHeaders(headers, preset.headers)
    return { platform, score, hits }
  })

  ranked.sort((a, b) => b.score - a.score)
  const best = ranked[0]
  if (!best) return { platform: 'unknown', score: 0, hits: [] }

  const preset = PLATFORM_PRESETS[best.platform as keyof typeof PLATFORM_PRESETS]
  if (best.score >= preset.threshold) {
    if (best.platform === 'meituan') {
      const joined = headers.map(normalizeHeader).join('|')
      if (joined.includes('大众点评') || sheet.includes('点评')) {
        return { ...best, platform: 'dianping' }
      }
    }
    return best
  }

  const xhsScore = scoreHeaders(headers, PLATFORM_PRESETS.xiaohongshu.headers)
  const headerText = headers.map(normalizeHeader).join('|')
  if (
    headerText.includes('小红书') ||
    headerText.includes('笔记') ||
    xhsScore.score >= PLATFORM_PRESETS.xiaohongshu.threshold
  ) {
    return { platform: 'xiaohongshu', score: Math.max(xhsScore.score, 0.35), hits: xhsScore.hits }
  }

  return { platform: 'unknown', score: best.score, hits: best.hits }
}

export function isInstructionSheet(sheetName: string, rows: string[][]): boolean {
  if (sheetName.includes('说明')) return true
  const preview = rows
    .slice(0, 4)
    .flat()
    .join('')
  return preview.includes('填写说明') || preview.includes('本表为说明')
}
