import { deltaTextClass } from '../lib/delta'

export function SignedDelta({
  value,
  digits = 1,
  suffix = '',
  prefix = '',
}: {
  value: number | null
  digits?: number
  suffix?: string
  prefix?: string
}) {
  if (value == null) return <span className="text-muted">—</span>
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return (
    <span className={deltaTextClass(value)}>
      {sign}
      {prefix}
      {Math.abs(value).toFixed(digits)}
      {suffix}
    </span>
  )
}
