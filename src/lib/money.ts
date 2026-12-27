export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function parseMoney(value: unknown): number {
  if (value == null || value === '') return 0
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value)
    .replace(/[¥￥,\s]/g, '')
    .replace(/元/g, '')
    .replace(/人民币/g, '')
  if (!text || text === '-' || text === '--') return 0
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : 0
}

export function centsToYuan(value: number): number {
  return round2(value / 100)
}

export function looksLikeCents(values: number[]): boolean {
  const positives = values.filter((value) => value > 0)
  if (positives.length < 3) return false
  const integers = positives.filter((value) => Number.isInteger(value))
  if (integers.length / positives.length < 0.8) return false
  const median = [...positives].sort((a, b) => a - b)[Math.floor(positives.length / 2)]
  return median >= 500
}

export function safeDiv(numerator: number, denominator: number): number {
  if (!denominator) return 0
  return numerator / denominator
}

export function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export function yuan(value: number): string {
  return `¥${round2(value).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}
