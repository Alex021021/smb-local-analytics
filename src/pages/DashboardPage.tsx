import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { t, platformLabel } from '../i18n'
import { computeAnalytics } from '../lib/analytics'
import { pct, yuan } from '../lib/money'
import { useStore } from '../store'

function KpiCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
    </div>
  )
}

export function DashboardPage() {
  const { settings, analytics, quality, records, loadDemo, adSpend, aliases, platform } = useStore()
  const lang = settings.lang
  const { kpis } = analytics
  const trend = computeAnalytics(records, adSpend, aliases, { month: 'all', platform })

  if (!records.length) {
    return (
      <div className="rounded-2xl border border-line bg-card p-8">
        <p>{t(lang, 'noData')}</p>
        <button className="mt-4 rounded-xl bg-accent px-4 py-2 text-white" onClick={loadDemo}>
          {t(lang, 'loadDemo')}
        </button>
      </div>
    )
  }

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold">{t(lang, 'dashboard')}</h1>
        <p className="text-sm text-muted mt-1">
          {settings.demoMode
            ? lang === 'zh'
              ? '巷口烘焙研究所 · 美团 / 大众点评 / 抖音来客 / 小红书'
              : '巷口烘焙研究所 demo shop · Meituan / Dianping / Douyin / Xiaohongshu'
            : lang === 'zh'
              ? '本地导入数据'
              : 'Locally imported data'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t(lang, 'gmv')} value={yuan(kpis.gmv)} hint={`${kpis.soldCount} ${lang === 'zh' ? '单' : 'orders'}`} />
        <KpiCard label={t(lang, 'verified')} value={yuan(kpis.verifiedRevenue)} hint={pct(kpis.redemptionRate)} />
        <KpiCard label={t(lang, 'net')} value={yuan(kpis.netReceivable)} />
        <KpiCard label={t(lang, 'contribution')} value={yuan(kpis.netContribution)} hint={`ROAS ${kpis.roas.toFixed(2)}`} />
        <KpiCard label={t(lang, 'redemptionRate')} value={pct(kpis.redemptionRate)} />
        <KpiCard label={t(lang, 'refundRate')} value={pct(kpis.refundRate)} />
        <KpiCard label={t(lang, 'takeRate')} value={pct(kpis.takeRate)} />
        <KpiCard label={t(lang, 'aov')} value={yuan(kpis.aov)} hint={`${t(lang, 'adRatio')} ${pct(kpis.adSpendRatio)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">{lang === 'zh' ? '月度趋势' : 'Monthly trend'}</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={trend.monthly}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="gmv" name="GMV" stroke="#c45c26" strokeWidth={2} />
                <Line type="monotone" dataKey="verifiedRevenue" name={lang === 'zh' ? '核销' : 'Verified'} stroke="#2f6f4e" strokeWidth={2} />
                <Line type="monotone" dataKey="netContribution" name={lang === 'zh' ? '净贡献' : 'Contribution'} stroke="#2b5f8a" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">{lang === 'zh' ? '平台对比' : 'Platform comparison'}</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={analytics.platforms.map((item) => ({ ...item, name: platformLabel(item.platform, lang) }))}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="gmv" name="GMV" fill="#c45c26" radius={[6, 6, 0, 0]} />
                <Bar dataKey="netReceivable" name={lang === 'zh' ? '实收' : 'Net'} fill="#2f6f4e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">{t(lang, 'quality')}</h2>
        <div className="grid gap-3 md:grid-cols-4 text-sm">
          <div>{lang === 'zh' ? '去重' : 'Duplicates removed'} {quality.duplicatesRemoved}</div>
          <div>{lang === 'zh' ? '说明页跳过' : 'Instruction sheets skipped'} {quality.instructionSheetsSkipped}</div>
          <div>{lang === 'zh' ? '美团公式异常' : 'Meituan formula issues'} {quality.meituanAnomalies.length}</div>
          <div>{lang === 'zh' ? '长 ID 保留' : 'Long IDs preserved'} {quality.longIdsPreserved}</div>
        </div>
        {quality.warnings.length ? (
          <ul className="mt-3 text-sm text-bad list-disc pl-5">
            {quality.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-good">
            {lang === 'zh' ? '当前数据集未发现阻断性问题。' : 'No blocking issues in the current dataset.'}
          </p>
        )}
      </section>
    </div>
  )
}
