import { NavLink, Route, Routes } from 'react-router-dom'
import {
  BarChart3,
  FileSpreadsheet,
  GitCompare,
  LayoutDashboard,
  Settings,
  Sparkles,
  Store,
} from 'lucide-react'
import { platformLabel, t } from './i18n'
import { useStore } from './store'
import { DashboardPage } from './pages/DashboardPage'
import { ImportPage } from './pages/ImportPage'
import { SkuPage } from './pages/SkuPage'
import { CompetitorsPage } from './pages/CompetitorsPage'
import { ReportPage } from './pages/ReportPage'
import { SettingsPage } from './pages/SettingsPage'

const nav = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard },
  { to: '/import', key: 'import', icon: FileSpreadsheet },
  { to: '/sku', key: 'sku', icon: BarChart3 },
  { to: '/competitors', key: 'competitors', icon: GitCompare },
  { to: '/report', key: 'report', icon: Sparkles },
  { to: '/settings', key: 'settings', icon: Settings },
] as const

export default function App() {
  const { settings, setSettings, analytics, month, platform, setMonth, setPlatform, records } = useStore()
  const lang = settings.lang

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="no-print bg-ink text-[#f4f1ea] px-4 py-5 lg:min-h-screen">
        <div className="flex items-center gap-3 px-2 mb-8">
          <div className="h-10 w-10 rounded-2xl bg-[#c45c26] grid place-items-center">
            <Store size={18} />
          </div>
          <div>
            <div className="font-semibold leading-tight">{t(lang, 'appName')}</div>
            <div className="text-xs text-[#d8cbb8]">{t(lang, 'appSub')}</div>
          </div>
        </div>
        <nav className="grid gap-1">
          {nav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
                    isActive ? 'bg-white/10 text-white' : 'text-[#d8cbb8] hover:bg-white/5'
                  }`
                }
              >
                <Icon size={16} />
                {t(lang, item.key)}
              </NavLink>
            )
          })}
        </nav>
        <p className="mt-8 px-2 text-xs leading-5 text-[#b7aa98]">{t(lang, 'privacy')}</p>
      </aside>

      <div className="min-w-0">
        <header className="no-print sticky top-0 z-10 border-b border-line bg-[#f4f1ea]/90 backdrop-blur px-4 py-3 flex flex-wrap items-center gap-3">
          <label className="text-sm text-muted">
            {t(lang, 'month')}
            <select
              className="ml-2 rounded-lg border border-line bg-card px-2 py-1.5"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="all">{t(lang, 'all')}</option>
              {analytics.months.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            {t(lang, 'platform')}
            <select
              className="ml-2 rounded-lg border border-line bg-card px-2 py-1.5"
              value={platform}
              onChange={(event) => setPlatform(event.target.value as typeof platform)}
            >
              {(['all', 'meituan', 'dianping', 'douyin', 'xiaohongshu'] as const).map((item) => (
                <option key={item} value={item}>
                  {platformLabel(item, lang)}
                </option>
              ))}
            </select>
          </label>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted">
              {analytics.kpis.soldCount} / {records.length} {lang === 'zh' ? '条记录' : 'records'}
            </span>
            <button
              className="rounded-lg border border-line bg-card px-3 py-1.5 text-sm"
              onClick={() => setSettings({ ...settings, lang: lang === 'zh' ? 'en' : 'zh' })}
            >
              {t(lang, 'language')}
            </button>
          </div>
        </header>
        <main className="p-4 lg:p-6">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/sku" element={<SkuPage />} />
            <Route path="/competitors" element={<CompetitorsPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
