import { t } from '../i18n'
import { DAILY_FREE_LIMIT, readDailyUsage } from '../lib/openrouter'
import { listMappings } from '../lib/mappingCache'
import { useStore } from '../store'

export function SettingsPage() {
  const { settings, setSettings, loadDemo, clearAll } = useStore()
  const lang = settings.lang
  const mappings = listMappings()

  return (
    <div className="grid gap-5 max-w-3xl">
      <h1 className="text-2xl font-semibold">{t(lang, 'settings')}</h1>
      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3">
        <label className="grid gap-1 text-sm">
          {t(lang, 'apiKey')}
          <input
            type="password"
            className="rounded-lg border border-line px-3 py-2"
            value={settings.apiKey}
            onChange={(event) => setSettings({ ...settings, apiKey: event.target.value })}
            placeholder="sk-or-..."
          />
        </label>
        <p className="text-sm text-muted">{t(lang, 'freeGuard')}</p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.allowPaidModels}
            onChange={(event) => setSettings({ ...settings, allowPaidModels: event.target.checked })}
          />
          {t(lang, 'paidOptIn')}
        </label>
        {settings.allowPaidModels ? (
          <p className="text-sm text-bad">已开启付费模型。请确认你理解可能产生费用。</p>
        ) : null}
        <p className="text-sm">
          {t(lang, 'dailyUsage')}: {readDailyUsage()} / {DAILY_FREE_LIMIT}
        </p>
        <p className="text-sm text-muted">{t(lang, 'privacy')}</p>
      </section>
      <section className="rounded-2xl border border-line bg-card p-4 flex flex-wrap gap-2">
        <button className="rounded-lg bg-accent text-white px-3 py-1.5" onClick={loadDemo}>
          {t(lang, 'loadDemo')}
        </button>
        <button className="rounded-lg border border-line px-3 py-1.5" onClick={clearAll}>
          {t(lang, 'clearData')}
        </button>
      </section>
      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-2">表头映射缓存</h2>
        {mappings.length ? (
          <ul className="text-sm grid gap-1">
            {mappings.map((item) => (
              <li key={`${item.platform}-${item.headerHash}`}>
                {item.platform} · {item.headerHash}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">暂无缓存。成功导入后会按平台 + 表头哈希记住映射。</p>
        )}
      </section>
    </div>
  )
}
