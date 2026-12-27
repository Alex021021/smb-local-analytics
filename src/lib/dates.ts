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
