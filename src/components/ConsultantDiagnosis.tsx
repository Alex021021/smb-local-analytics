import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { deltaClass, signedPct, signedYuan } from '../lib/delta'
import type { DiagnosisBundle, StructuredDiagnosis } from '../lib/diagnosis'
import { pct, yuan } from '../lib/money'
import { bridgeChartRows, waterfallChartRows } from '../lib/variance'
import { platformLabel } from '../i18n'
import type { Lang } from '../types'

function WaterfallChart({ rows }: { rows: ReturnType<typeof waterfallChartRows> }) {
  return (
    <div className="h-72">
      <ResponsiveContainer>
        <BarChart data={rows}>
          <CartesianGrid stroke="#eadfce" />
          <XAxis dataKey="name" interval={0} angle={-16} textAnchor="end" height={70} tick={{ fontSize: 11 }} />
          <YAxis />
          <Tooltip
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

export function ConsultantDiagnosis({
  bundle,
  diagnosis,
  lang,
}: {
  bundle: DiagnosisBundle
  diagnosis: StructuredDiagnosis
  lang: Lang
}) {
  const maxRoas = Math.max(1, ...bundle.efficiency.map((item) => item.roas))
  const quadrants = ['立即执行', '重点规划', '有空优化', '暂缓放弃'] as const

  return (
    <div className="grid gap-5">
      <section className="print-card rounded-2xl border border-line bg-card p-4 grid gap-3">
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

      <section className="print-card rounded-2xl border border-line bg-card p-4">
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

      <section className="print-card rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">毛利 / 净贡献瀑布图</h2>
        <WaterfallChart rows={waterfallChartRows(bundle.waterfall.current)} />
        <p className="mt-2 text-sm text-muted">
          本期净贡献 {yuan(bundle.waterfall.currentNet)} · 基准期 {yuan(bundle.waterfall.baselineNet)} · 核对
          {bundle.waterfall.reconciled ? '通过' : '未通过'}
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="print-card rounded-2xl border border-line bg-card p-4">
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
        </section>
        <section className="print-card rounded-2xl border border-line bg-card p-4">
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

      <section className="print-card rounded-2xl border border-line bg-card overflow-auto">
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
        <section className="print-card rounded-2xl border border-line bg-card p-4">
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
        <section className="print-card rounded-2xl border border-line bg-card p-4">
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

      <section className="print-card rounded-2xl border border-line bg-card p-4">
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

      <section className="print-card rounded-2xl border border-line bg-card p-4">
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
    </div>
  )
}
