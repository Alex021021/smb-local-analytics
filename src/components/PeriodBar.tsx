import { periodLabel, PERIOD_PRESETS, formatRange, compareModeLabel } from '../lib/period'
import { t } from '../i18n'
import { useStore } from '../store'

export function PeriodBar() {
  const { settings, period, setPreset, setCustomRange, setCompareRange } = useStore()
  const lang = settings.lang

  return (
    <section className="no-print border-b border-line bg-[#faf6ef] px-4 py-3 grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t(lang, 'period')}</span>
        {PERIOD_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`rounded-full px-3 py-1 text-sm border ${
              period.preset === preset ? 'bg-ink text-white border-ink' : 'bg-card border-line'
            }`}
            onClick={() => setPreset(preset)}
          >
            {periodLabel(preset, lang)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1 text-muted">
          {t(lang, 'startDate')}
          <input
            type="date"
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-ink"
            value={period.current.start}
            onChange={(event) =>
              setCustomRange({ start: event.target.value, end: period.current.end || event.target.value })
            }
          />
        </label>
        <label className="grid gap-1 text-muted">
          {t(lang, 'endDate')}
          <input
            type="date"
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-ink"
            value={period.current.end}
            onChange={(event) =>
              setCustomRange({ start: period.current.start || event.target.value, end: event.target.value })
            }
          />
        </label>
        <label className="grid gap-1 text-muted">
          {t(lang, 'compareStart')}
          <input
            type="date"
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-ink"
            value={period.baseline?.start ?? ''}
            onChange={(event) =>
              setCompareRange({
                start: event.target.value,
                end: period.baseline?.end || event.target.value,
              })
            }
          />
        </label>
        <label className="grid gap-1 text-muted">
          {t(lang, 'compareEnd')}
          <input
            type="date"
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-ink"
            value={period.baseline?.end ?? ''}
            onChange={(event) =>
              setCompareRange({
                start: period.baseline?.start || event.target.value,
                end: event.target.value,
              })
            }
          />
        </label>
        <p className="text-xs text-muted pb-1">
          {t(lang, 'currentPeriod')}: {formatRange(period.current.start ? period.current : null, lang)}
          {' · '}
          {t(lang, 'baselinePeriod')}: {formatRange(period.baseline, lang)}
          {' · '}
          {compareModeLabel(period.compareMode, lang)}
        </p>
      </div>
    </section>
  )
}
