export function parseDate(value: unknown): string {
  if (value == null || value === '') return ''
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return toIsoDateTime(value)
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const excelEpoch = Date.UTC(1899, 11, 30)
    const date = new Date(excelEpoch + value * 86400000)
    return toIsoDateTime(date)
  }
  const text = String(value).trim()
  if (!text) return ''
  const normalized = text
    .replace(/年/g, '-')
    .replace(/月/g, '-')
    .replace(/日/g, ' ')
    .replace(/\./g, '-')
    .replace(/\//g, '-')
  const parsed = new Date(normalized)
  if (!Number.isNaN(parsed.getTime())) return toIsoDateTime(parsed)
  const match = text.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (match) {
    const [, year, month, day] = match
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  }
  return text
}

export function monthKey(value: string): string {
  const match = value.match(/(\d{4})-(\d{2})/)
  if (match) return `${match[1]}-${match[2]}`
  const parsed = parseDate(value)
  const again = parsed.match(/(\d{4})-(\d{2})/)
  return again ? `${again[1]}-${again[2]}` : ''
}

export function toIsoDateTime(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  if (hours === '00' && minutes === '00' && seconds === '00') {
    return `${year}-${month}-${day}`
  }
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

export function previousMonth(month: string): string {
  const [yearText, monthText] = month.split('-')
  const year = Number(yearText)
  const monthIndex = Number(monthText)
  if (!year || !monthIndex) return ''
  if (monthIndex === 1) return `${year - 1}-12`
  return `${year}-${String(monthIndex - 1).padStart(2, '0')}`
}

export function isoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseIsoDate(value: string): Date {
  const [yearText, monthText, dayText] = value.slice(0, 10).split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  return new Date(year || 1970, (month || 1) - 1, day || 1)
}

export function addDays(value: string, days: number): string {
  const date = parseIsoDate(value)
  date.setDate(date.getDate() + days)
  return isoDate(date)
}

export function addMonthsClamped(value: string, months: number): string {
  const date = parseIsoDate(value)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return isoDate(date)
}

export function startOfMonth(value: string): string {
  return `${value.slice(0, 7)}-01`
}

export function endOfMonth(value: string): string {
  const date = parseIsoDate(startOfMonth(value))
  return isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0))
}

export function daysInclusive(start: string, end: string): number {
  const from = parseIsoDate(start).getTime()
  const to = parseIsoDate(end).getTime()
  return Math.round((to - from) / 86400000) + 1
}

export function eachDay(start: string, end: string): string[] {
  if (!start || !end || start > end) return []
  const days: string[] = []
  let cursor = start
  while (cursor <= end) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return days
}

export function dayKey(value: string): string {
  const match = value.match(/(\d{4}-\d{2}-\d{2})/)
  if (match) return match[1] as string
  const parsed = parseDate(value)
  const again = parsed.match(/(\d{4}-\d{2}-\d{2})/)
  return again ? (again[1] as string) : ''
}

export function monthStartFrom(value: string): string {
  const key = monthKey(value)
  return key ? `${key}-01` : ''
}

export function daysInMonth(month: string): number {
  const start = startOfMonth(`${month}-01`)
  return daysInclusive(start, endOfMonth(start))
}

export function overlapDays(month: string, start: string, end: string): number {
  const monthStart = startOfMonth(`${month}-01`)
  const monthEnd = endOfMonth(monthStart)
  const from = start > monthStart ? start : monthStart
  const to = end < monthEnd ? end : monthEnd
  if (from > to) return 0
  return daysInclusive(from, to)
}
