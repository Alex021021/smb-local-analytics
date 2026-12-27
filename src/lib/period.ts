import type { Lang } from '../types'
import {
  addDays,
  addMonthsClamped,
  daysInclusive,
  endOfMonth,
  isoDate,
  startOfMonth,
} from './dates'

export type PeriodPreset =
  | 'yesterday'
  | 'lastWeek'
  | 'lastMonth'
  | 'past3Months'
  | 'past6Months'
  | 'lastYear'
  | 'all'
  | 'custom'

export type CompareMode = 'previous' | 'yoy' | 'none'

export interface DateRange {
  start: string
  end: string
}

export interface PeriodSelection {
  preset: PeriodPreset
  current: DateRange
  baseline: DateRange | null
  compareMode: CompareMode
}

export const PERIOD_PRESETS: PeriodPreset[] = [
  'yesterday',
  'lastWeek',
  'lastMonth',
  'past3Months',
  'past6Months',
  'lastYear',
  'all',
]

export function todayIso(now = new Date()): string {
  return isoDate(now)
}

export function previousEqualRange(start: string, end: string): DateRange {
  const length = Math.max(1, daysInclusive(start, end))
  const baselineEnd = addDays(start, -1)
  const baselineStart = addDays(baselineEnd, -(length - 1))
  return { start: baselineStart, end: baselineEnd }
}

export function yoyRange(start: string, end: string): DateRange {
  return {
    start: addMonthsClamped(start, -12),
    end: addMonthsClamped(end, -12),
  }
}

export function emptyRange(): DateRange {
  return { start: '', end: '' }
}

export function resolvePreset(
  preset: PeriodPreset,
  now = new Date(),
  custom?: { current?: DateRange; baseline?: DateRange | null; compareMode?: CompareMode },
): PeriodSelection {
  const today = todayIso(now)
  const yesterday = addDays(today, -1)

  if (preset === 'yesterday') {
    const current = { start: yesterday, end: yesterday }
    return { preset, current, baseline: previousEqualRange(current.start, current.end), compareMode: 'previous' }
  }

  if (preset === 'lastWeek') {
    const current = { start: addDays(yesterday, -6), end: yesterday }
    return { preset, current, baseline: previousEqualRange(current.start, current.end), compareMode: 'previous' }
  }

  if (preset === 'lastMonth') {
    const lastMonthEnd = addDays(startOfMonth(today), -1)
    const current = { start: startOfMonth(lastMonthEnd), end: endOfMonth(lastMonthEnd) }
    const baselineEnd = addDays(current.start, -1)
    return {
      preset,
      current,
      baseline: { start: startOfMonth(baselineEnd), end: endOfMonth(baselineEnd) },
      compareMode: 'previous',
    }
  }

  if (preset === 'past3Months') {
    const current = { start: addDays(addMonthsClamped(today, -3), 1), end: today }
    return { preset, current, baseline: previousEqualRange(current.start, current.end), compareMode: 'previous' }
  }

  if (preset === 'past6Months') {
    const current = { start: addDays(addMonthsClamped(today, -6), 1), end: today }
    return { preset, current, baseline: previousEqualRange(current.start, current.end), compareMode: 'previous' }
  }

  if (preset === 'lastYear') {
    const current = { start: `${now.getFullYear()}-01-01`, end: today }
    return { preset, current, baseline: yoyRange(current.start, current.end), compareMode: 'yoy' }
  }

  if (preset === 'custom') {
    const current = custom?.current?.start && custom.current.end ? custom.current : { start: today, end: today }
    const compareMode = custom?.compareMode ?? 'previous'
    const baseline =
      compareMode === 'none'
        ? null
        : custom?.baseline?.start && custom.baseline.end
          ? custom.baseline
          : compareMode === 'yoy'
            ? yoyRange(current.start, current.end)
            : previousEqualRange(current.start, current.end)
    return { preset, current, baseline, compareMode }
  }

  return { preset: 'all', current: emptyRange(), baseline: null, compareMode: 'none' }
}

export function defaultPeriod(now = new Date()): PeriodSelection {
  return resolvePreset('all', now)
}

export function formatRange(range: DateRange | null | undefined, lang: Lang): string {
  if (!range?.start || !range.end) return lang === 'zh' ? '全部数据' : 'All time'
  if (range.start === range.end) return range.start
  return `${range.start} ~ ${range.end}`
}

export function periodLabel(preset: PeriodPreset, lang: Lang): string {
  const zh: Record<PeriodPreset, string> = {
    yesterday: '昨天',
    lastWeek: '上一周',
    lastMonth: '上个月',
    past3Months: '前 3 个月',
    past6Months: '前半年',
    lastYear: '去年',
    all: '全部数据',
    custom: '自定义日期范围',
  }
  const en: Record<PeriodPreset, string> = {
    yesterday: 'Yesterday',
    lastWeek: 'Last week',
    lastMonth: 'Last month',
    past3Months: 'Past 3 months',
    past6Months: 'Past 6 months',
    lastYear: 'Last year',
    all: 'All time',
    custom: 'Custom range',
  }
  return (lang === 'zh' ? zh : en)[preset]
}

export function compareModeLabel(mode: CompareMode, lang: Lang): string {
  if (mode === 'yoy') return lang === 'zh' ? '同比去年同期' : 'Year over year'
  if (mode === 'previous') return lang === 'zh' ? '对比上一周期' : 'Previous period'
  return lang === 'zh' ? '不对比' : 'No comparison'
}

export function inDateRange(day: string, range: DateRange | null | undefined): boolean {
  if (!range?.start || !range.end) return true
  if (!day) return false
  return day >= range.start && day <= range.end
}

export function trendGranularity(range: DateRange | null | undefined): 'day' | 'month' {
  if (!range?.start || !range.end) return 'month'
  return daysInclusive(range.start, range.end) <= 62 ? 'day' : 'month'
}
