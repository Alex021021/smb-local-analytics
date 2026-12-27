import { pct } from './money'
import type { Lang } from '../types'

export type DeltaTone = 'good' | 'bad' | 'muted' | 'neutral'

export function isMissingDelta(value: number | null | undefined): boolean {
  return value == null || Number.isNaN(value)
}

/** Green = increase / positive delta, red = decrease / negative delta, gray = 0 or missing. */
export function deltaTone(value: number | null | undefined): 'good' | 'bad' | 'muted' {
  if (value == null || Number.isNaN(value) || value === 0) return 'muted'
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

export function deltaClass(value: number | null | undefined): string {
  return deltaTextClass(value)
}

export function deltaFill(value: number | null | undefined): string {
  const tone = deltaTone(value)
  if (tone === 'good') return '#2f6f4e'
  if (tone === 'bad') return '#b42318'
  return '#6f675c'
}

export function signedNumber(value: number | null | undefined, digits = 1): string {
  if (isMissingDelta(value)) return '—'
  const amount = value as number
  const prefix = amount > 0 ? '+' : ''
  return `${prefix}${amount.toFixed(digits)}`
}

export function signedPct(value: number | null | undefined): string {
  if (isMissingDelta(value)) return '—'
  const amount = (value as number) * 100
  const prefix = amount > 0 ? '+' : ''
  return `${prefix}${amount.toFixed(1)}%`
}

export function signedYuan(value: number | null | undefined): string {
  if (isMissingDelta(value)) return '—'
  const amount = value as number
  const prefix = amount > 0 ? '+' : amount < 0 ? '-' : ''
  return `${prefix}¥${Math.abs(amount).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}
