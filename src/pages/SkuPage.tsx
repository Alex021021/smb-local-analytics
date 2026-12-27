import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Cell,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { t } from '../i18n'
import { pct, yuan } from '../lib/money'
import { formatRange, periodLabel } from '../lib/period'
import { useStore } from '../store'
import { DeltaBadge } from '../components/DeltaBadge'
import { deltaTextClass, deltaTone } from '../lib/delta'
import { skuChartFill } from '../lib/report'

export function SkuPage() {
  const { settings, analytics, aliases, setAliases, period } = useStore()
  const lang = settings.lang
  const [canonical, setCanonical] = useState('')
  const [aliasText, setAliasText] = useState('')
  const scatterData = analytics.skus.map((sku) => ({ ...sku, momGrowth: sku.momGrowth ?? 0 }))

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold">{t(lang, 'sku')}</h1>
        <p className="text-sm text-muted mt-1">
          {periodLabel(period.preset, lang)} · {formatRange(period.current.start ? period.current : null, lang)}
          {' · '}
          {t(lang, 'baselinePeriod')} {formatRange(period.baseline, lang)}
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">ABC / 核销贡献</h2>
          <div className="h-80">
            <ResponsiveContainer>
              <BarChart data={analytics.skus} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis type="number" />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  interval={0}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  formatter={(value) => [yuan(Number(value ?? 0)), lang === 'zh' ? '核销' : 'Verified']}
                  labelFormatter={(label) => String(label)}
                />
                <Bar dataKey="verifiedRevenue" radius={[0, 6, 6, 0]}>
                  {analytics.skus.map((sku) => (
                    <Cell key={sku.name} fill={skuChartFill(sku.momGrowth, sku.declining)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">份额 vs 环比</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <ScatterChart>
                <CartesianGrid stroke="#eadfce" />
                <XAxis type="number" dataKey="share" name="份额" domain={[0, 0.6]} tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`} />
                <YAxis type="number" dataKey="momGrowth" name="环比" tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`} />
                <ZAxis dataKey="verifiedRevenue" range={[60, 240]} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter data={scatterData}>
                  {scatterData.map((sku) => (
                    <Cell
                      key={sku.name}
                      fill={deltaTone(sku.momGrowth) === 'good' ? '#2f6f4e' : deltaTone(sku.momGrowth) === 'bad' ? '#b42318' : '#6f675c'}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">SKU</th>
              <th>ABC</th>
              <th>核销</th>
              <th>份额</th>
              <th>对比</th>
              <th>预警</th>
            </tr>
          </thead>
          <tbody>
            {analytics.skus.map((sku) => (
              <tr key={sku.name} className="border-t border-line">
                <td className="p-3">{sku.name}</td>
                <td>{sku.abc}</td>
                <td>{yuan(sku.verifiedRevenue)}</td>
                <td>{pct(sku.share)}</td>
                <td className={deltaTextClass(sku.momGrowth)}>{sku.momGrowth == null ? '—' : <DeltaBadge value={sku.momGrowth} lang={lang} />}</td>
                <td className={sku.declining ? 'text-bad' : 'text-muted'}>{sku.declineReason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">{t(lang, 'declining')}</h2>
        {analytics.decliningSkus.length ? (
          <ul className="text-sm grid gap-2">
            {analytics.decliningSkus.map((sku) => (
              <li key={sku.name} className="text-bad">
                {sku.name} · {sku.declineReason}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">暂无下滑 SKU。</p>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3">
        <h2 className="font-medium">商品别名映射 product_aliases</h2>
        <div className="grid gap-2 md:grid-cols-3">
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="标准名" value={canonical} onChange={(e) => setCanonical(e.target.value)} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="别名，逗号分隔" value={aliasText} onChange={(e) => setAliasText(e.target.value)} />
          <button
            className="rounded-lg bg-ink text-white px-3 py-1.5"
            onClick={() => {
              if (!canonical.trim()) return
              setAliases([
                ...aliases,
                {
                  id: `alias-${Date.now()}`,
                  canonical: canonical.trim(),
                  aliases: aliasText.split(/[,，]/).map((item) => item.trim()).filter(Boolean),
                },
              ])
              setCanonical('')
              setAliasText('')
            }}
          >
            保存别名
          </button>
        </div>
        <ul className="text-sm grid gap-1">
          {aliases.map((alias) => (
            <li key={alias.id}>
              {alias.canonical} ← {alias.aliases.join(' / ')}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
