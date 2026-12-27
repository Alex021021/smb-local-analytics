import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  buildRuleBasedReport,
  buildStructuredRuleDiagnosis,
  diagnosisPrompt,
  type StructuredDiagnosis,
} from '../lib/consultant'
import { datasetHash } from '../lib/hash'
import {
  chatWithFallback,
  DIAGNOSIS_CHAIN,
  readCachedReport,
  readDailyUsage,
  writeCachedReport,
} from '../lib/openrouter'
import { buildMarkdownReport, downloadText, exportDiagnosisExcel } from '../lib/export'
import {
  buildKpiCards,
  competitorRows,
  deltasToMom,
  monthlyTrend,
  platformChartRows,
  skuAlertRows,
  skuChartRows,
  structuredDiagnosisFromMarkdown,
} from '../lib/report'
import { pct, yuan } from '../lib/money'
import { formatRange, periodLabel } from '../lib/period'
import { t, platformLabel } from '../i18n'
import { useStore } from '../store'
import type { Lang } from '../types'
import { MarkdownView } from '../components/MarkdownView'
import { DeltaBadge } from '../components/DeltaBadge'
import { SignedDelta } from '../components/SignedDelta'
import { ConsultantDiagnosis } from '../components/ConsultantDiagnosis'
import { buildDiagnosisBundle, diagnosisPayload, parseStructuredDiagnosis, type StructuredDiagnosis as ConsultantGradeDiagnosis } from '../lib/diagnosis'
import { extractJsonObject } from '../lib/openrouter'

type SortDir = 'asc' | 'desc'

function MomBadge({ value, lang }: { value: number | null; lang: Lang }) {
  return <DeltaBadge value={value} lang={lang} />
}

function RateBadge({ value, warnAbove, goodAbove }: { value: number; warnAbove?: number; goodAbove?: number }) {
  const bad = warnAbove != null ? value > warnAbove : goodAbove != null ? value < goodAbove : false
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${bad ? 'text-bad bg-[#fdecea]' : 'text-good bg-[#e7f3ec]'}`}>
      {pct(value)}
    </span>
  )
}

function AbcPill({ abc }: { abc: 'A' | 'B' | 'C' }) {
  const tone = abc === 'A' ? 'bg-[#f4e3d4] text-accent' : abc === 'B' ? 'bg-[#e7eef5] text-info' : 'bg-[#f4efe6] text-muted'
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{abc}</span>
}

function PriorityBadge({ priority, lang }: { priority: 'high' | 'medium' | 'low'; lang: Lang }) {
  const label =
    lang === 'zh'
      ? priority === 'high'
        ? '高优先'
        : priority === 'medium'
          ? '中优先'
          : '常规'
      : priority === 'high'
        ? 'High'
        : priority === 'medium'
          ? 'Medium'
          : 'Normal'
  const tone =
    priority === 'high' ? 'bg-[#fdecea] text-bad' : priority === 'medium' ? 'bg-[#fff4de] text-[#8a5a12]' : 'bg-[#e7f3ec] text-good'
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>
}

export function ReportPage() {
  const { settings, analytics, quality, competitors, observations, records, adSpend, aliases, month, platform, period, loadDemo } =
    useStore()
  const lang = settings.lang
  const periodMeta = useMemo(
    () => ({
      current: formatRange(period.current.start ? period.current : null, lang),
      baseline: formatRange(period.baseline, lang),
      preset: periodLabel(period.preset, lang),
    }),
    [period, lang],
  )
  const hash = useMemo(
    () => datasetHash({ kpis: analytics.kpis, quality, competitors, observations, period: periodMeta }),
    [analytics.kpis, quality, competitors, observations, periodMeta],
  )
  const [aiReport, setAiReport] = useState<{ hash: string; lang: typeof lang; markdown: string } | null>(null)
  const bundle = useMemo(
    () =>
      buildDiagnosisBundle({
        records,
        adSpend,
        aliases,
        competitors,
        observations,
        quality,
        analytics,
        month,
        platform,
        lang,
        demoMode: settings.demoMode,
        startDate: period.current.start || undefined,
        endDate: period.current.end || undefined,
        baselineStart: period.baseline?.start,
        baselineEnd: period.baseline?.end,
        currentLabel: periodMeta.current,
        baselineLabel: period.baseline?.start ? periodMeta.baseline : undefined,
      }),
    [records, adSpend, aliases, competitors, observations, quality, analytics, month, platform, lang, settings.demoMode, period, periodMeta],
  )
  const [consultantDiagnosis, setConsultantDiagnosis] = useState<ConsultantGradeDiagnosis>(bundle.diagnosis)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setConsultantDiagnosis(bundle.diagnosis)
  }, [bundle])
  const [message, setMessage] = useState('')
  const source = aiReport && aiReport.hash === hash && aiReport.lang === lang ? 'ai' : 'rules'
  const aiMarkdown = source === 'ai' ? (aiReport?.markdown ?? '') : ''
  const [platformSort, setPlatformSort] = useState<{ key: string; dir: SortDir }>({ key: 'gmv', dir: 'desc' })
  const [skuSort, setSkuSort] = useState<{ key: string; dir: SortDir }>({ key: 'verifiedRevenue', dir: 'desc' })

  const mom = useMemo(() => deltasToMom(analytics.deltas), [analytics.deltas])
  const kpiCards = useMemo(() => buildKpiCards(analytics, mom, lang), [analytics, mom, lang])
  const trend = useMemo(
    () =>
      monthlyTrend(
        analytics.trend.map((point) => ({
          month: point.key,
          gmv: point.gmv,
          verifiedRevenue: point.verifiedRevenue,
          netReceivable: point.netReceivable,
          adSpend: point.adSpend,
          netContribution: point.netContribution,
          soldCount: point.soldCount,
          verifiedCount: point.verifiedCount,
        })),
      ),
    [analytics.trend],
  )
  const platformBars = useMemo(() => platformChartRows(analytics.platforms, lang), [analytics.platforms, lang])
  const skuBars = useMemo(() => skuChartRows(analytics.skus), [analytics.skus])
  const skuRows = useMemo(() => skuAlertRows(analytics.skus), [analytics.skus])
  const rivals = useMemo(
    () => competitorRows(competitors, observations, analytics.kpis.aov),
    [competitors, observations, analytics.kpis.aov],
  )

  const ruleDiagnosis = useMemo(
    () => buildStructuredRuleDiagnosis(analytics, quality, competitors, observations, lang, periodMeta),
    [analytics, quality, competitors, observations, lang, periodMeta],
  )
  const diagnosis: StructuredDiagnosis = useMemo(() => {
    if (source === 'ai' && aiMarkdown) return structuredDiagnosisFromMarkdown(aiMarkdown, lang)
    return ruleDiagnosis
  }, [source, aiMarkdown, lang, ruleDiagnosis])

  const markdown = source === 'ai' && aiMarkdown ? aiMarkdown : buildRuleBasedReport(analytics, quality, competitors, observations, lang, periodMeta)
  const fullMarkdown = buildMarkdownReport(analytics, quality, markdown, periodMeta)

  function generateRules() {
    setAiReport(null)
    setConsultantDiagnosis(bundle.diagnosis)
    setMessage(lang === 'zh' ? '已生成本地规则诊断。' : 'Rule-based diagnosis generated.')
  }

  async function generateAi() {
    if (!settings.apiKey) {
      generateRules()
      setMessage(lang === 'zh' ? '未填写 API Key，已回退到本地规则诊断。' : 'No API key, used the local rule engine.')
      return
    }
    const cached = readCachedReport(hash)
    if (cached) {
      try {
        const parsed = parseStructuredDiagnosis(extractJsonObject(cached))
        if (parsed) setConsultantDiagnosis(parsed)
      } catch {
        // Older markdown caches still render through MarkdownView.
      }
      setAiReport({ hash, lang, markdown: cached })
      setMessage(lang === 'zh' ? '已复用本地缓存报告。' : 'Loaded cached report.')
      return
    }
    setBusy(true)
    try {
      const competitorContext = observations.slice(0, 8).map((item) => ({
        competitor: competitors.find((c) => c.id === item.competitorId)?.name,
        dealName: item.dealName,
        groupBuyPrice: item.groupBuyPrice,
        discountPct: item.discountPct,
        soldCount: item.soldCount,
      }))
      const result = await chatWithFallback({
        apiKey: settings.apiKey,
        chain: DIAGNOSIS_CHAIN,
        allowPaidModels: settings.allowPaidModels,
        jsonMode: true,
        messages: [
          { role: 'system', content: 'Return JSON only. Never invent metrics. Never recompute numbers.' },
          { role: 'user', content: diagnosisPrompt(diagnosisPayload(bundle, quality), competitorContext, lang) },
        ],
      })
      const parsed = parseStructuredDiagnosis(extractJsonObject(result.content))
      if (parsed) setConsultantDiagnosis(parsed)
      setAiReport({ hash, lang, markdown: result.content })
      writeCachedReport(hash, result.content)
      setMessage(`AI · ${result.model}`)
    } catch (error) {
      generateRules()
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const sortedPlatforms = useMemo(() => {
    const rows = [...analytics.platforms]
    rows.sort((a, b) => {
      const left = a[platformSort.key as keyof typeof a]
      const right = b[platformSort.key as keyof typeof b]
      const delta = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right))
      return platformSort.dir === 'asc' ? delta : -delta
    })
    return rows
  }, [analytics.platforms, platformSort])

  const sortedSkus = useMemo(() => {
    const rows = [...skuRows]
    rows.sort((a, b) => {
      const left = a[skuSort.key as keyof typeof a]
      const right = b[skuSort.key as keyof typeof b]
      const leftValue = left == null ? Number.NEGATIVE_INFINITY : left
      const rightValue = right == null ? Number.NEGATIVE_INFINITY : right
      const delta =
        typeof leftValue === 'number' && typeof rightValue === 'number'
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue))
      return skuSort.dir === 'asc' ? delta : -delta
    })
    return rows
  }, [skuRows, skuSort])

  function togglePlatformSort(key: string) {
    setPlatformSort((prev) => ({ key, dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc' }))
  }

  function toggleSkuSort(key: string) {
    setSkuSort((prev) => ({ key, dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc' }))
  }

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
    <div className="grid gap-5 print-sheet">
      <div className="no-print flex flex-wrap gap-2 items-center">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">{t(lang, 'report')}</h1>
          <p className="text-sm text-muted">
            {periodMeta.preset} · {t(lang, 'currentPeriod')} {periodMeta.current} · {t(lang, 'baselinePeriod')} {periodMeta.baseline}
          </p>
        </div>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={generateRules}>
          {t(lang, 'generateRules')}
        </button>
        <button className="rounded-lg bg-accent text-white px-3 py-1.5" onClick={() => void generateAi()} disabled={busy}>
          {busy ? (lang === 'zh' ? '生成中…' : 'Generating…') : t(lang, 'generateAi')}
        </button>
        <button
          className="rounded-lg bg-ink text-white px-3 py-1.5"
          onClick={() => exportDiagnosisExcel(analytics, quality, diagnosis, lang, periodMeta, bundle)}
        >
          {t(lang, 'exportXlsx')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => downloadText('smb-monthly-report.md', fullMarkdown)}>
          {t(lang, 'exportMd')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => window.print()}>
          {t(lang, 'print')}
        </button>
      </div>
      <div className="hidden print:block">
        <h1 className="text-2xl font-semibold">{t(lang, 'report')}</h1>
        <p className="text-sm text-muted">{diagnosis.title}</p>
      </div>
      <p className="no-print text-sm text-muted">
        {t(lang, 'dailyUsage')}: {readDailyUsage()} / 50
      </p>
      {message ? <p className="no-print text-sm">{message}</p> : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => (
          <div key={card.key} className="print-card rounded-2xl border border-line bg-card p-4 shadow-sm">
            <div className="text-xs text-muted">{card.label}</div>
            <div className={`mt-2 text-2xl font-semibold tracking-tight ${card.tone === 'bad' ? 'text-bad' : card.tone === 'good' ? 'text-good' : ''}`}>
              {card.value}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {card.mom != null || card.key === 'gmv' || card.key === 'verified' || card.key === 'contribution' || card.key === 'adSpend' || card.key === 'roas' ? (
                <MomBadge value={card.mom} lang={lang} />
              ) : null}
              {card.hint ? <span className="text-xs text-muted">{card.hint}</span> : null}
            </div>
          </div>
        ))}
      </section>

      <ConsultantDiagnosis bundle={bundle} diagnosis={consultantDiagnosis} lang={lang} />

      <section className="print-card rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">{t(lang, 'trendChart')}</h2>
        <div className="chart-box">
          <ResponsiveContainer>
            <LineChart data={trend}>
              <CartesianGrid stroke="#eadfce" />
              <XAxis dataKey="month" />
              <YAxis yAxisId="money" />
              <YAxis yAxisId="roas" orientation="right" />
              <Tooltip />
              <Legend />
              <Line yAxisId="money" type="monotone" dataKey="gmv" name="GMV" stroke="#c45c26" strokeWidth={2} dot={trend.length < 3} />
              <Line yAxisId="money" type="monotone" dataKey="verifiedRevenue" name={lang === 'zh' ? '核销收入' : 'Verified'} stroke="#2f6f4e" strokeWidth={2} dot={trend.length < 3} />
              <Line yAxisId="money" type="monotone" dataKey="netContribution" name={lang === 'zh' ? '净贡献' : 'Contribution'} stroke="#2b5f8a" strokeWidth={2} dot={trend.length < 3} />
              <Line yAxisId="money" type="monotone" dataKey="adSpend" name={lang === 'zh' ? '推广花费' : 'Ad spend'} stroke="#e8b86d" strokeWidth={2} dot={trend.length < 3} />
              <Line yAxisId="roas" type="monotone" dataKey="roas" name="ROAS" stroke="#6f675c" strokeWidth={2} dot={trend.length < 3} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="print-card rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">{t(lang, 'platformChart')}</h2>
          <div className="chart-box">
            <ResponsiveContainer>
              <BarChart data={platformBars}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="gmv" name="GMV" fill="#c45c26" radius={[6, 6, 0, 0]} />
                <Bar dataKey="netReceivable" name={lang === 'zh' ? '商家实收' : 'Net receivable'} fill="#2f6f4e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="feesAndAds" name={lang === 'zh' ? '费用+推广' : 'Fees + ads'} fill="#2b5f8a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="print-card rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">{t(lang, 'skuChart')}</h2>
          <div className="chart-box">
            <ResponsiveContainer>
              <BarChart data={skuBars} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis type="number" />
                <YAxis type="category" dataKey="name" width={150} interval={0} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="verifiedRevenue" name={lang === 'zh' ? '核销收入' : 'Verified'} radius={[0, 6, 6, 0]}>
                  {skuBars.map((sku) => (
                    <Cell key={sku.name} fill={sku.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted">
            {lang === 'zh' ? '绿色为对比上升，红色为对比下降或下滑预警，灰色为持平或暂无对比。' : 'Green marks an increase, red marks a decline or alert, gray marks flat or unknown change.'}
          </p>
        </section>
      </div>

      <section className="print-card rounded-2xl border border-line bg-card overflow-auto">
        <div className="px-4 pt-4">
          <h2 className="font-medium">{t(lang, 'platformTable')}</h2>
        </div>
        <table className="data-table mt-2">
          <thead>
            <tr>
              <th>
                <button type="button" onClick={() => togglePlatformSort('platform')}>
                  {t(lang, 'platform')}
                </button>
              </th>
              <th className="num">
                <button type="button" onClick={() => togglePlatformSort('gmv')}>
                  GMV
                </button>
              </th>
              <th className="num">{lang === 'zh' ? '核销收入' : 'Verified'}</th>
              <th className="num">
                <button type="button" onClick={() => togglePlatformSort('netReceivable')}>
                  {lang === 'zh' ? '商家实收' : 'Net'}
                </button>
              </th>
              <th className="num">{lang === 'zh' ? '平台费用' : 'Fees'}</th>
              <th className="num">{lang === 'zh' ? '推广花费' : 'Ad spend'}</th>
              <th className="num">
                <button type="button" onClick={() => togglePlatformSort('netContribution')}>
                  {lang === 'zh' ? '净贡献' : 'Contribution'}
                </button>
              </th>
              <th>ROAS</th>
              <th>{lang === 'zh' ? '退款率' : 'Refund'}</th>
            </tr>
          </thead>
          <tbody>
            {sortedPlatforms.map((item) => (
              <tr key={item.platform}>
                <td>{platformLabel(item.platform, lang)}</td>
                <td className="num">{yuan(item.gmv)}</td>
                <td className="num">{yuan(item.verifiedRevenue)}</td>
                <td className="num">{yuan(item.netReceivable)}</td>
                <td className="num">{yuan(item.platformFees)}</td>
                <td className="num">{yuan(item.adSpend)}</td>
                <td className="num">{yuan(item.netContribution)}</td>
                <td>
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${item.roas >= 2 ? 'text-good bg-[#e7f3ec]' : 'text-bad bg-[#fdecea]'}`}>
                    {item.roas.toFixed(2)}
                  </span>
                </td>
                <td>
                  <RateBadge value={item.refundRate} warnAbove={0.1} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="print-card rounded-2xl border border-line bg-card overflow-auto">
        <div className="px-4 pt-4">
          <h2 className="font-medium">{t(lang, 'skuTable')}</h2>
        </div>
        <table className="data-table mt-2">
          <thead>
            <tr>
              <th>SKU</th>
              <th>ABC</th>
              <th className="num">
                <button type="button" onClick={() => toggleSkuSort('verifiedRevenue')}>
                  {lang === 'zh' ? '核销' : 'Verified'}
                </button>
              </th>
              <th className="num">{lang === 'zh' ? '份额' : 'Share'}</th>
              <th className="num">
                <button type="button" onClick={() => toggleSkuSort('momGrowth')}>
                  {lang === 'zh' ? '环比' : 'MoM'}
                </button>
              </th>
              <th>{lang === 'zh' ? '预警' : 'Alert'}</th>
            </tr>
          </thead>
          <tbody>
            {sortedSkus.map((sku) => (
              <tr key={sku.name}>
                <td>{sku.name}</td>
                <td>
                  <AbcPill abc={sku.abc} />
                </td>
                <td className="num">{yuan(sku.verifiedRevenue)}</td>
                <td className="num">{pct(sku.share)}</td>
                <td className="num">
                  {sku.momGrowth == null ? '—' : <MomBadge value={sku.momGrowth} lang={lang} />}
                </td>
                <td className={sku.declining ? 'text-bad' : 'text-muted'}>{sku.declineReason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {rivals.length ? (
        <section className="print-card rounded-2xl border border-line bg-card overflow-auto">
          <div className="px-4 pt-4">
            <h2 className="font-medium">{t(lang, 'competitorTable')}</h2>
          </div>
          <table className="data-table mt-2">
            <thead>
              <tr>
                <th>{lang === 'zh' ? '日期' : 'Date'}</th>
                <th>{lang === 'zh' ? '竞品' : 'Competitor'}</th>
                <th>{lang === 'zh' ? '套餐' : 'Deal'}</th>
                <th className="num">{lang === 'zh' ? '团购价' : 'Deal price'}</th>
                <th className="num">{lang === 'zh' ? '价格变化' : 'Price Δ'}</th>
                <th className="num">{lang === 'zh' ? '折扣' : 'Discount'}</th>
                <th className="num">{lang === 'zh' ? '折扣变化' : 'Discount Δ'}</th>
                <th className="num">{lang === 'zh' ? '已售' : 'Sold'}</th>
                <th className="num">{lang === 'zh' ? '销量变化' : 'Sold Δ'}</th>
                <th className="num">{lang === 'zh' ? '评分变化' : 'Rating Δ'}</th>
                <th className="num">{lang === 'zh' ? '评价变化' : 'Reviews Δ'}</th>
                <th className="num">{lang === 'zh' ? '对照自有客单价' : 'Vs own AOV'}</th>
              </tr>
            </thead>
            <tbody>
              {rivals.map((item) => (
                <tr key={`${item.date}-${item.dealName}-${item.competitor}`}>
                  <td>{item.date}</td>
                  <td>{item.competitor}</td>
                  <td>{item.dealName}</td>
                  <td className="num">{yuan(item.groupBuyPrice)}</td>
                  <td className="num">
                    <SignedDelta value={item.priceDelta} digits={2} prefix="¥" />
                  </td>
                  <td className="num">{item.discountPct.toFixed(1)}%</td>
                  <td className="num">
                    <SignedDelta value={item.discountDelta} digits={1} suffix="pp" />
                  </td>
                  <td className="num">{item.soldCount}</td>
                  <td className="num">
                    <SignedDelta value={item.soldDelta} digits={0} />
                  </td>
                  <td className="num">
                    <SignedDelta value={item.ratingDelta} digits={1} />
                  </td>
                  <td className="num">
                    <SignedDelta value={item.reviewDelta} digits={0} />
                  </td>
                  <td className="num">
                    <SignedDelta value={item.vsAov} digits={2} prefix="¥" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="print-card rounded-2xl border border-line bg-card p-5 grid gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{t(lang, 'diagnosisTitle')}</h2>
            <span className="rounded-full bg-[#f4efe6] px-2 py-0.5 text-xs text-muted">
              {diagnosis.source === 'ai' ? 'AI' : lang === 'zh' ? '规则引擎' : 'Rule engine'}
            </span>
          </div>
          {source === 'ai' && aiMarkdown ? null : (
            <>
              <h3 className="mt-2 font-medium">{diagnosis.title}</h3>
              {diagnosis.intro ? <p className="mt-1 text-sm text-muted">{diagnosis.intro}</p> : null}
            </>
          )}
        </div>

        {source === 'ai' && aiMarkdown ? (
          <MarkdownView markdown={aiMarkdown} />
        ) : (
          <>
            <div>
              <h3 className="font-medium mb-2">{t(lang, 'findings')}</h3>
              <ul className="grid gap-2 text-sm">
                {diagnosis.findings.map((item) => (
                  <li key={item} className="rounded-xl bg-[#faf6ef] px-3 py-2">
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {diagnosis.extraSections.map((section) => (
              <div key={section.title}>
                <h3 className="font-medium mb-2">{section.title}</h3>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-sm mb-2">
                    {paragraph}
                  </p>
                ))}
                <ul className="grid gap-2 text-sm">
                  {section.items.map((item) => (
                    <li key={item} className="rounded-xl border border-line px-3 py-2">
                      {item}
                    </li>
                  ))}
                </ul>
                {section.tables?.map((table, tableIndex) => (
                  <div key={tableIndex} className="mt-2 overflow-auto rounded-xl border border-line">
                    <table className="data-table">
                      <thead>
                        <tr>
                          {table.headers.map((header) => (
                            <th key={header}>{header}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <td key={cellIndex}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}

        {diagnosis.actions.length ? (
          <div>
            <h3 className="font-medium mb-2">{t(lang, 'actionPlan')}</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {diagnosis.actions.map((action) => (
                <div key={action.text} className="rounded-xl border border-line p-3">
                  <PriorityBadge priority={action.priority} lang={lang} />
                  <p className="mt-2 text-sm leading-6">{action.text}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {diagnosis.quality.length ? (
          <div>
            <h3 className="font-medium mb-2">{t(lang, 'quality')}</h3>
            <ul className="text-sm grid gap-1 text-muted">
              {diagnosis.quality.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  )
}
