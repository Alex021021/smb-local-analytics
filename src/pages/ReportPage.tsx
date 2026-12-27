import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  LabelList,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { diagnosisPrompt } from '../lib/consultant'
import { deltaClass, signedPct, signedYuan } from '../lib/delta'
import {
  buildDiagnosisBundle,
  diagnosisPayload,
  parseStructuredDiagnosis,
  type StructuredDiagnosis,
} from '../lib/diagnosis'
import { datasetHash } from '../lib/hash'
import { pct, yuan } from '../lib/money'
import {
  chatWithFallback,
  DIAGNOSIS_CHAIN,
  extractJsonObject,
  readCachedReport,
  readDailyUsage,
  writeCachedReport,
} from '../lib/openrouter'
import { bridgeChartRows, waterfallChartRows } from '../lib/variance'
import { buildMarkdownReport, downloadText, exportDiagnosisExcel } from '../lib/export'
import { t, platformLabel } from '../i18n'
import { useStore } from '../store'

function KpiCard({
  label,
  value,
  hint,
  delta,
}: {
  label: string
  value: string
  hint?: string
  delta?: number | null
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
      {delta != null ? <div className={`mt-1 text-xs ${deltaClass(delta)}`}>{signedPct(delta)} vs 基准期</div> : null}
    </div>
  )
}

function WaterfallChart({ rows }: { rows: ReturnType<typeof waterfallChartRows> }) {
  return (
    <div className="h-72">
      <ResponsiveContainer>
        <BarChart data={rows}>
          <CartesianGrid stroke="#eadfce" />
          <XAxis dataKey="name" interval={0} angle={-16} textAnchor="end" height={70} tick={{ fontSize: 11 }} />
          <YAxis />
          <Tooltip
            formatter={(value, name) => [yuan(Number(value) || 0), name === 'amount' ? '金额' : String(name)]}
            labelFormatter={(label) => String(label)}
            content={({ payload, label }) => {
              const row = payload?.[0]?.payload as { amount?: number } | undefined
              if (!row) return null
              return (
                <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow-sm">
                  <div className="font-medium">{String(label)}</div>
                  <div className={deltaClass(row.amount)}>{yuan(row.amount ?? 0)}</div>
                </div>
              )
            }}
          />
          <Bar dataKey="base" stackId="w" fill="transparent" />
          <Bar dataKey="rise" stackId="w" fill="#2f6f4e" name="上升" />
          <Bar dataKey="fall" stackId="w" fill="#b42318" name="下降" />
          <Bar dataKey="total" stackId="w" name="合计">
            {rows.map((row) => (
              <Cell key={row.name} fill={row.amount >= 0 ? '#2b5f8a' : '#b42318'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function ReportPage() {
  const { settings, analytics, quality, competitors, observations, records, adSpend, aliases, month, platform } = useStore()
  const lang = settings.lang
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
      }),
    [records, adSpend, aliases, competitors, observations, quality, analytics, month, platform, lang, settings.demoMode],
  )
  const hash = useMemo(
    () => datasetHash({ kpis: analytics.kpis, quality, competitors, observations, month, platform }),
    [analytics.kpis, quality, competitors, observations, month, platform],
  )
  const [diagnosis, setDiagnosis] = useState<StructuredDiagnosis>(bundle.diagnosis)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const gmvDelta = bundle.baselineKpis.gmv ? (bundle.periodKpis.gmv - bundle.baselineKpis.gmv) / bundle.baselineKpis.gmv : null
  const verifiedDelta = bundle.baselineKpis.verifiedRevenue
    ? (bundle.periodKpis.verifiedRevenue - bundle.baselineKpis.verifiedRevenue) / bundle.baselineKpis.verifiedRevenue
    : null
  const netDelta = bundle.baselineKpis.netReceivable
    ? (bundle.periodKpis.netReceivable - bundle.baselineKpis.netReceivable) / bundle.baselineKpis.netReceivable
    : null
  const contribDelta = bundle.baselineKpis.netContribution
    ? (bundle.periodKpis.netContribution - bundle.baselineKpis.netContribution) / bundle.baselineKpis.netContribution
    : null
  const maxRoas = Math.max(1, ...bundle.efficiency.map((item) => item.roas))

  function generateRules() {
    setDiagnosis(bundle.diagnosis)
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
        const parsed = parseStructuredDiagnosis(JSON.parse(cached))
        if (parsed) {
          setDiagnosis(parsed)
          setMessage(lang === 'zh' ? '已复用本地缓存报告。' : 'Loaded cached report.')
          return
        }
      } catch {
        // Fall through to a fresh request if an older markdown cache is present.
      }
    }
    setBusy(true)
    try {
      const result = await chatWithFallback({
        apiKey: settings.apiKey,
        chain: DIAGNOSIS_CHAIN,
        allowPaidModels: settings.allowPaidModels,
        jsonMode: true,
        messages: [
          { role: 'system', content: 'Return JSON only. Never invent metrics. Never recompute numbers.' },
          { role: 'user', content: diagnosisPrompt(diagnosisPayload(bundle, quality), bundle.matrix, lang) },
        ],
      })
      const parsed = parseStructuredDiagnosis(extractJsonObject(result.content))
      if (!parsed) throw new Error(lang === 'zh' ? '模型未返回有效诊断 JSON' : 'Model did not return diagnosis JSON')
      setDiagnosis(parsed)
      writeCachedReport(hash, JSON.stringify(parsed))
      setMessage(`AI · ${result.model}`)
    } catch (error) {
      generateRules()
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const markdown = [
    `# ${diagnosis.executiveSummary.situation}`,
    diagnosis.executiveSummary.headlineMetricChange,
    diagnosis.executiveSummary.keyWin,
    diagnosis.executiveSummary.keyConcern,
    diagnosis.executiveSummary.topPriorityAction,
  ].join('\n\n')
  const full = buildMarkdownReport(analytics, quality, markdown)
  const quadrants = ['立即执行', '重点规划', '有空优化', '暂缓放弃'] as const

  return (
    <div className="grid gap-5">
      <div className="no-print flex flex-wrap gap-2 items-center">
        <h1 className="text-2xl font-semibold mr-auto">{t(lang, 'report')}</h1>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={generateRules}>
          {t(lang, 'generateRules')}
        </button>
        <button className="rounded-lg bg-accent text-white px-3 py-1.5" onClick={() => void generateAi()} disabled={busy}>
          {busy ? '生成中…' : t(lang, 'generateAi')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => downloadText('smb-monthly-report.md', full)}>
          {t(lang, 'exportMd')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => exportDiagnosisExcel(analytics, { ...bundle, diagnosis })}>
          {t(lang, 'exportXlsx')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => window.print()}>
          {t(lang, 'print')}
        </button>
      </div>
      <p className="no-print text-sm text-muted">
        {t(lang, 'dailyUsage')}: {readDailyUsage()} / 50 · {bundle.currentMonth || '全部'} vs {bundle.baselineMonth || '—'}
      </p>
      {message ? <p className="no-print text-sm">{message}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t(lang, 'gmv')} value={yuan(analytics.kpis.gmv)} hint={`${analytics.kpis.soldCount} 单`} delta={gmvDelta} />
        <KpiCard label={t(lang, 'verified')} value={yuan(analytics.kpis.verifiedRevenue)} hint={pct(analytics.kpis.redemptionRate)} delta={verifiedDelta} />
        <KpiCard label={t(lang, 'net')} value={yuan(analytics.kpis.netReceivable)} delta={netDelta} />
        <KpiCard label={t(lang, 'contribution')} value={yuan(analytics.kpis.netContribution)} hint={`ROAS ${analytics.kpis.roas.toFixed(2)}`} delta={contribDelta} />
        <KpiCard label={t(lang, 'redemptionRate')} value={pct(analytics.kpis.redemptionRate)} />
        <KpiCard label={t(lang, 'refundRate')} value={pct(analytics.kpis.refundRate)} />
        <KpiCard label={t(lang, 'takeRate')} value={pct(analytics.kpis.takeRate)} />
        <KpiCard label={t(lang, 'aov')} value={yuan(analytics.kpis.aov)} hint={`${t(lang, 'adRatio')} ${pct(analytics.kpis.adSpendRatio)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">{lang === 'zh' ? '月度趋势' : 'Monthly trend'}</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={analytics.monthly}>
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
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3">
        <h2 className="font-medium">SCQA 高层结论</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">Situation · 周期与背景</div>
            <p className="mt-1 text-sm">{diagnosis.executiveSummary.situation}</p>
          </div>
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">Headline Metric Change</div>
            <p className="mt-1 text-sm">{diagnosis.executiveSummary.headlineMetricChange}</p>
          </div>
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">最大亮点</div>
            <p className="mt-1 text-sm">{diagnosis.executiveSummary.keyWin}</p>
          </div>
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">最大风险</div>
            <p className="mt-1 text-sm">{diagnosis.executiveSummary.keyConcern}</p>
          </div>
        </div>
        <div className="rounded-xl border border-line p-3">
          <div className="text-xs text-muted">Top Priority Action</div>
          <p className="mt-1 text-sm">{diagnosis.executiveSummary.topPriorityAction}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">营收差异桥：量 / 价 / 结构</h2>
        <WaterfallChart rows={bridgeChartRows(bundle.bridge)} />
        <table className="w-full text-sm mt-4">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-2">驱动因素</th>
              <th>金额变化</th>
              <th>占总变动%</th>
              <th>累计</th>
            </tr>
          </thead>
          <tbody>
            {bundle.bridge.drivers.map((driver) => (
              <tr key={driver.name} className="border-t border-line">
                <td className="py-2">{driver.name}</td>
                <td className={deltaClass(driver.amount)}>{signedYuan(driver.amount)}</td>
                <td className={deltaClass(driver.shareOfVariance)}>{signedPct(driver.shareOfVariance)}</td>
                <td className={deltaClass(driver.cumulative)}>{signedYuan(driver.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm">
          核对：{yuan(bundle.bridge.baselineRevenue)} + 各驱动 = {yuan(bundle.bridge.currentRevenue)} ·{' '}
          <span className={bundle.bridge.reconciled ? 'text-good' : 'text-bad'}>
            {bundle.bridge.reconciled ? '通过' : '未通过'}
          </span>
        </p>
        <ul className="mt-3 grid gap-1 text-sm">
          {diagnosis.varianceNarrative.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">毛利 / 净贡献瀑布图</h2>
        <WaterfallChart rows={waterfallChartRows(bundle.waterfall.current)} />
        <p className="mt-2 text-sm text-muted">
          本期净贡献 {yuan(bundle.waterfall.currentNet)} · 基准期 {yuan(bundle.waterfall.baselineNet)} · 核对
          {bundle.waterfall.reconciled ? '通过' : '未通过'}
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">渠道效率四象限</h2>
          <div className="h-80">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 28, right: 36, bottom: 28, left: 12 }}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis
                  type="number"
                  dataKey="feeRate"
                  name="综合费率"
                  domain={[0, 'auto']}
                  tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`}
                  label={{ value: '推广费率+抽佣率', position: 'insideBottom', offset: -12 }}
                />
                <YAxis
                  type="number"
                  dataKey="roas"
                  name="ROAS"
                  domain={[0, Math.ceil(maxRoas + 1.5)]}
                  label={{ value: 'ROAS', angle: -90, position: 'insideLeft' }}
                />
                <ZAxis type="number" dataKey="gmv" range={[80, 360]} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter
                  name="渠道"
                  data={bundle.efficiency.map((item) => ({ ...item, name: platformLabel(item.platform, lang) }))}
                  fill="#2b5f8a"
                >
                  <LabelList dataKey="name" position="top" />
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full text-sm mt-3">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1">渠道</th>
                <th>综合费率</th>
                <th>ROAS</th>
                <th>GMV</th>
              </tr>
            </thead>
            <tbody>
              {bundle.efficiency.map((item) => (
                <tr key={item.platform} className="border-t border-line">
                  <td className="py-1">{platformLabel(item.platform, lang)}</td>
                  <td>{pct(item.feeRate)}</td>
                  <td>{item.roas.toFixed(2)}</td>
                  <td>{yuan(item.gmv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">转化漏斗</h2>
          <div className="grid gap-3">
            {bundle.funnel.stages.map((stage) => (
              <div key={stage.name}>
                <div className="flex justify-between text-sm">
                  <span>{stage.name}</span>
                  <span>
                    {yuan(stage.amount)}
                    {stage.rateFromPrevious != null ? ` · ${pct(stage.rateFromPrevious)}` : ''}
                  </span>
                </div>
                <div className="mt-1 h-3 rounded-full bg-[#efe7d8]">
                  <div
                    className="h-3 rounded-full bg-accent"
                    style={{ width: `${Math.max(8, (stage.amount / (bundle.funnel.stages[0]?.amount || 1)) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm">
            最大漏损：{bundle.funnel.biggestLeakage} · {yuan(bundle.funnel.leakageAmount)}
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">关键指标（按金额影响排序）</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">指标</th>
              <th>本期</th>
              <th>基准期</th>
              <th>变化</th>
              <th>重要性/状态</th>
            </tr>
          </thead>
          <tbody>
            {bundle.keyMetrics.map((row) => (
              <tr key={row.metric} className="border-t border-line">
                <td className="p-3">{row.metric}</td>
                <td>{row.current}</td>
                <td>{row.baseline}</td>
                <td className={deltaClass(row.change)}>{row.changeLabel}</td>
                <td>
                  {row.material ? '显著 · ' : ''}
                  {row.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">做对了什么</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-2">事项</th>
                <th>证据</th>
                <th>假设</th>
              </tr>
            </thead>
            <tbody>
              {diagnosis.whatWorked.map((row) => (
                <tr key={row.title} className="border-t border-line">
                  <td className="py-2 pr-2">{row.title}</td>
                  <td className="pr-2">{row.evidence}</td>
                  <td>{row.hypothesis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">待改进项</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-2">事项</th>
                <th>证据</th>
                <th>假设</th>
              </tr>
            </thead>
            <tbody>
              {diagnosis.needsImprovement.map((row) => (
                <tr key={row.title} className="border-t border-line">
                  <td className="py-2 pr-2">{row.title}</td>
                  <td className="pr-2">{row.evidence}</td>
                  <td>{row.hypothesis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">影响力×投入度 行动优先级矩阵</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {quadrants.map((quadrant) => (
            <div key={quadrant} className="rounded-xl border border-line p-3 min-h-28">
              <div className="font-medium">{quadrant}</div>
              <ul className="mt-2 grid gap-2 text-sm">
                {diagnosis.actions
                  .filter((action) => action.quadrant === quadrant)
                  .map((action) => (
                    <li key={action.title}>
                      <div>{action.title}</div>
                      <div className="text-muted">{action.why}</div>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">下周期 Top 3 聚焦目标</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {diagnosis.nextPeriodFocus.slice(0, 3).map((item) => (
            <div key={item.goal} className="rounded-xl border border-line p-3">
              <div className="font-medium">{item.goal}</div>
              <div className="text-sm text-muted mt-1">{item.targetMetric}</div>
              <div className="text-sm mt-1">{item.targetValue}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">SKU 明细</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">SKU</th>
              <th>ABC</th>
              <th>核销</th>
              <th>份额</th>
              <th>环比</th>
            </tr>
          </thead>
          <tbody>
            {analytics.skus.map((sku) => (
              <tr key={sku.name} className="border-t border-line">
                <td className="p-3">{sku.name}</td>
                <td>{sku.abc}</td>
                <td>{yuan(sku.verifiedRevenue)}</td>
                <td>{pct(sku.share)}</td>
                <td className={deltaClass(sku.momGrowth)}>{sku.momGrowth == null ? '—' : signedPct(sku.momGrowth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
