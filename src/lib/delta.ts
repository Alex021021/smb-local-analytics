import { pct } from './money'
import type { Lang } from '../types'

export function deltaTone(value: number | null | undefined): 'good' | 'bad' | 'muted' {
  if (value == null || value === 0) return 'muted'
  return value > 0 ? 'good' : 'bad'
}

export function formatDelta(value: number | null | undefined, lang: Lang, prefix?: string): string {
  const label = prefix ?? (lang === 'zh' ? '对比' : 'vs')
  if (value == null) return `${label} —`
  const sign = value > 0 ? '+' : ''
  return `${label} ${sign}${pct(value)}`
}

export function deltaTextClass(value: number | null | undefined): string {
  const tone = deltaTone(value)
  if (tone === 'good') return 'text-good'
  if (tone === 'bad') return 'text-bad'
  return 'text-muted'
}
