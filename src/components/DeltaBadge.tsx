import { deltaTone, formatDelta } from '../lib/delta'
import type { Lang } from '../types'

export function DeltaBadge({
  value,
  lang,
  prefix,
}: {
  value: number | null | undefined
  lang: Lang
  prefix?: string
}) {
  const tone = deltaTone(value)
  const className =
    tone === 'good'
      ? 'text-good bg-[#e7f3ec]'
      : tone === 'bad'
        ? 'text-bad bg-[#fdecea]'
        : 'text-muted bg-[#f4efe6]'
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{formatDelta(value, lang, prefix)}</span>
}
