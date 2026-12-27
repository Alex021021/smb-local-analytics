import type {
  AdSpendEntry,
  AnalyticsResult,
  Competitor,
  CompetitorObservation,
  DataQualityReport,
  KpiSnapshot,
  Lang,
  NormalizedRecord,
  Platform,
  ProductAlias,
} from '../types'
import { platformLabel } from '../i18n'
import { computeAnalytics } from './analytics'
import {
  buildComparisonMatrix,
  buildOurStorePublic,
  buildRuleBasedCompetitorBrief,
  enrichCompetitors,
  type ComparisonMatrix,
  type OurStorePublic,
} from './competitors'
import { previousMonth } from './dates'
import { pct, round2, yuan } from './money'
import {
  buildEfficiencyPoints,
  buildFunnelDropoff,
  buildMarginWaterfall,
  decomposeRevenueVariance,
  type EfficiencyPoint,
  type FunnelDropoff,
  type MarginWaterfall,
  type VarianceBridge,
} from './variance'

export type ImpactLevel = 'high' | 'medium' | 'low'
export type EffortLevel = 'high' | 'medium' | 'low'
export type ActionQuadrant = '立即执行' | '重点规划' | '有空优化' | '暂缓放弃'
export type MetricStatus = '显著上升' | '显著下降' | '平稳' | '缺失'

export interface ExecutiveSummary {
  situation: string
  headlineMetricChange: string
  keyWin: string
  keyConcern: string
  topPriorityAction: string
}

export interface KeyMetricRow {
  metric: string
  current: string
  baseline: string
  change: number | null
  changeLabel: string
  yuanImpact: number
  material: boolean
  status: MetricStatus
}

export interface InsightRow {
  title: string
  evidence: string
  hypothesis: string
}

export interface ActionItem {
  title: string
  why: string
  impact: ImpactLevel
  effort: EffortLevel
  quadrant: ActionQuadrant
}

export interface FocusItem {
  goal: string
  targetMetric: string
  targetValue: string
}

export interface StructuredDiagnosis {
  source: 'rules' | 'ai'
  executiveSummary: ExecutiveSummary
  varianceNarrative: string[]
  whatWorked: InsightRow[]
  needsImprovement: InsightRow[]
  actions: ActionItem[]
  nextPeriodFocus: FocusItem[]
}

export interface DiagnosisBundle {
  currentMonth: string
  baselineMonth: string
  current: AnalyticsResult
  baseline: AnalyticsResult
  periodKpis: KpiSnapshot
  baselineKpis: KpiSnapshot
  bridge: VarianceBridge
  waterfall: MarginWaterfall
  funnel: FunnelDropoff
  efficiency: EfficiencyPoint[]
  keyMetrics: KeyMetricRow[]
  matrix: ComparisonMatrix
  ourStore: OurStorePublic
  diagnosis: StructuredDiagnosis
}

export function actionQuadrant(impact: ImpactLevel, effort: EffortLevel): ActionQuadrant {
  const highImpact = impact === 'high'
  const highEffort = effort === 'high'
  if (highImpact && !highEffort) return '立即执行'
  if (highImpact && highEffort) return '重点规划'
  if (!highImpact && !highEffort) return '有空优化'
  return '暂缓放弃'
}

function pctChange(current: number, baseline: number): number | null {
  if (!baseline) return current ? 1 : 0
  return (current - baseline) / Math.abs(baseline)
}

function metricStatus(change: number | null, mom: boolean): MetricStatus {
  if (change == null) return '缺失'
  const threshold = mom ? 0.2 : 0.15
  if (change >= threshold) return '显著上升'
  if (change <= -threshold) return '显著下降'
  return '平稳'
}

export function buildKeyMetrics(current: KpiSnapshot, baseline: KpiSnapshot, mom: boolean): KeyMetricRow[] {
  const rows: Array<{ metric: string; current: number; baseline: number; money: boolean; format: (value: number) => string }> = [
    { metric: '售卖 GMV', current: current.gmv, baseline: baseline.gmv, money: true, format: yuan },
    { metric: '核销金额', current: current.verifiedRevenue, baseline: baseline.verifiedRevenue, money: true, format: yuan },
    { metric: '商家实收', current: current.netReceivable, baseline: baseline.netReceivable, money: true, format: yuan },
    { metric: '净贡献', current: current.netContribution, baseline: baseline.netContribution, money: true, format: yuan },
    { metric: '退款', current: current.refunds, baseline: baseline.refunds, money: true, format: yuan },
    { metric: '推广花费', current: current.adSpend, baseline: baseline.adSpend, money: true, format: yuan },
    { metric: '核销率', current: current.redemptionRate, baseline: baseline.redemptionRate, money: false, format: pct },
    { metric: '退款率', current: current.refundRate, baseline: baseline.refundRate, money: false, format: pct },
    { metric: '抽佣率', current: current.takeRate, baseline: baseline.takeRate, money: false, format: pct },
    { metric: 'ROAS', current: current.roas, baseline: baseline.roas, money: false, format: (value) => value.toFixed(2) },
    { metric: '客单价', current: current.aov, baseline: baseline.aov, money: true, format: yuan },
  ]
  return rows
    .map((row) => {
      const change = pctChange(row.current, row.baseline)
      const yuanImpact = row.money ? round2(row.current - row.baseline) : round2((row.current - row.baseline) * (current.gmv || 1))
      return {
        metric: row.metric,
        current: row.format(row.current),
        baseline: row.format(row.baseline),
        change,
        changeLabel: change == null ? '—' : `${change > 0 ? '+' : ''}${(change * 100).toFixed(1)}%`,
        yuanImpact,
        material: change != null && Math.abs(change) >= (mom ? 0.2 : 0.15),
        status: metricStatus(change, mom),
      }
    })
    .sort((a, b) => Math.abs(b.yuanImpact) - Math.abs(a.yuanImpact))
}

export function buildRuleBasedDiagnosis(
  bundle: Omit<DiagnosisBundle, 'diagnosis'>,
  quality: DataQualityReport,
  lang: Lang,
): StructuredDiagnosis {
  const { periodKpis, baselineKpis, bridge, funnel, current, baselineMonth, currentMonth } = bundle
  const zh = lang === 'zh'
  const gmvChange = pctChange(periodKpis.gmv, baselineKpis.gmv)
  const topSku = current.skus[0]
  const weakSku = current.decliningSkus[0]
  const bestPlatform = [...current.platforms].sort((a, b) => b.netContribution - a.netContribution)[0]
  const material = bundle.keyMetrics.filter((row) => row.material)

  const executiveSummary: ExecutiveSummary = {
    situation: zh
      ? `${currentMonth || '本期'} 对照基准期 ${baselineMonth || '上期'}。售卖 GMV ${yuan(periodKpis.gmv)}，核销 ${yuan(periodKpis.verifiedRevenue)}，净贡献 ${yuan(periodKpis.netContribution)}。`
      : `${currentMonth || 'current'} vs baseline ${baselineMonth || 'prior'}. GMV ${yuan(periodKpis.gmv)}, verified ${yuan(periodKpis.verifiedRevenue)}, contribution ${yuan(periodKpis.netContribution)}.`,
    headlineMetricChange: zh
      ? `售卖 GMV 较基准期 ${gmvChange == null ? '—' : `${gmvChange > 0 ? '+' : ''}${(gmvChange * 100).toFixed(1)}%`}（${yuan(periodKpis.gmv - baselineKpis.gmv)}）。差异桥：量 ${yuan(bridge.volumeEffect)} / 价 ${yuan(bridge.priceEffect)} / 结构 ${yuan(bridge.mixEffect)}。`
      : `GMV vs baseline ${gmvChange == null ? '—' : `${(gmvChange * 100).toFixed(1)}%`}. Bridge volume ${yuan(bridge.volumeEffect)}, price ${yuan(bridge.priceEffect)}, mix ${yuan(bridge.mixEffect)}.`,
    keyWin: topSku
      ? zh
        ? `最大亮点：${topSku.name} 核销 ${yuan(topSku.verifiedRevenue)}，ABC=${topSku.abc}。`
        : `Key win: ${topSku.name} verified ${yuan(topSku.verifiedRevenue)}, class ${topSku.abc}.`
      : zh
        ? '本期暂无 SKU 亮点。'
        : 'No SKU win yet.',
    keyConcern: weakSku
      ? zh
        ? `最大风险：${weakSku.name} ${weakSku.declineReason}。漏损最大环节是 ${funnel.biggestLeakage}（${yuan(funnel.leakageAmount)}）。`
        : `Key concern: ${weakSku.name} ${weakSku.declineReason}. Largest leak ${funnel.biggestLeakage} (${yuan(funnel.leakageAmount)}).`
      : zh
        ? `最大风险：漏损最大环节是 ${funnel.biggestLeakage}（${yuan(funnel.leakageAmount)}）。`
        : `Key concern: largest leak is ${funnel.biggestLeakage} (${yuan(funnel.leakageAmount)}).`,
    topPriorityAction:
      periodKpis.redemptionRate < 0.75
        ? zh
          ? '立即执行：核销前提醒与到期前 48 小时触达，先堵住核销漏损。'
          : 'Do first: remind unused vouchers 48h before expiry.'
        : periodKpis.adSpendRatio > 0.25
          ? zh
            ? '立即执行：暂停 ROAS 低于 2 的推广计划，预算回到 A 类 SKU。'
            : 'Do first: pause ad plans with ROAS below 2.'
          : zh
            ? '立即执行：守住头部品库存与出杯速度，并用套餐组合应对竞品引流款。'
            : 'Do first: protect class-A throughput and answer rival traffic deals with bundles.',
  }

  const varianceNarrative = [
    zh
      ? `基准期营收 ${yuan(bridge.baselineRevenue)}，本期 ${yuan(bridge.currentRevenue)}，核对 ${bridge.reconciled ? '通过' : '未通过'}。`
      : `Baseline ${yuan(bridge.baselineRevenue)}, current ${yuan(bridge.currentRevenue)}, reconciled=${bridge.reconciled}.`,
    zh
      ? `量效应 ${yuan(bridge.volumeEffect)}：销量变化按基准期均价计价。`
      : `Volume effect ${yuan(bridge.volumeEffect)} values quantity change at baseline ASP.`,
    zh
      ? `价效应 ${yuan(bridge.priceEffect)}：本期销量按单价变化计价。`
      : `Price effect ${yuan(bridge.priceEffect)} applies ASP change to current quantity.`,
    zh
      ? `结构效应 ${yuan(bridge.mixEffect)}：SKU 销量结构相对基准期的偏移。`
      : `Mix effect ${yuan(bridge.mixEffect)} captures SKU mix shift versus baseline.`,
  ]

  const whatWorked: InsightRow[] = []
  if (bestPlatform) {
    whatWorked.push({
      title: zh
        ? `${platformLabel(bestPlatform.platform, 'zh')} 净贡献领先`
        : `${platformLabel(bestPlatform.platform, 'en')} leads contribution`,
      evidence: zh
        ? `净贡献 ${yuan(bestPlatform.netContribution)}，ROAS ${bestPlatform.roas.toFixed(2)}。`
        : `Contribution ${yuan(bestPlatform.netContribution)}, ROAS ${bestPlatform.roas.toFixed(2)}.`,
      hypothesis: zh ? '数据支持的假设：该渠道核销与抽佣结构更健康，值得保留预算。' : 'Hypothesis: this channel converts with a healthier take-rate mix.',
    })
  }
  if (topSku) {
    whatWorked.push({
      title: zh ? `${topSku.name} 贡献集中` : `${topSku.name} concentrates contribution`,
      evidence: zh ? `核销份额 ${(topSku.share * 100).toFixed(1)}%。` : `Verified share ${(topSku.share * 100).toFixed(1)}%.`,
      hypothesis: zh ? '数据支持的假设：头部品仍是到店理由，应保证高峰供给。' : 'Hypothesis: the hero SKU still drives visits; protect peak supply.',
    })
  }
  if (periodKpis.refundRate <= 0.1) {
    whatWorked.push({
      title: zh ? '退款率可控' : 'Refunds contained',
      evidence: zh ? `退款率 ${pct(periodKpis.refundRate)}。` : `Refund rate ${pct(periodKpis.refundRate)}.`,
      hypothesis: zh ? '数据支持的假设：履约与描述基本匹配，继续抽检异常单即可。' : 'Hypothesis: fulfillment matches listing; keep sampling exceptions.',
    })
  }

  const needsImprovement: InsightRow[] = []
  if (periodKpis.refunds > baselineKpis.refunds * 1.15 || periodKpis.refundRate > baselineKpis.refundRate + 0.02) {
    needsImprovement.push({
      title: zh ? '退款金额上升' : 'Refunds increased',
      evidence: zh
        ? `退款 ${yuan(baselineKpis.refunds)} → ${yuan(periodKpis.refunds)}，退款率 ${pct(periodKpis.refundRate)}。`
        : `Refunds ${yuan(baselineKpis.refunds)} → ${yuan(periodKpis.refunds)}, rate ${pct(periodKpis.refundRate)}.`,
      hypothesis: zh
        ? '数据支持的假设：高峰供给或套餐描述与到店体验不一致，需先抽检退款单再决定是否改价。'
        : 'Hypothesis: peak-hour supply or listing mismatch; sample refund tickets before changing price.',
    })
  }
  if (periodKpis.redemptionRate < 0.8) {
    needsImprovement.push({
      title: zh ? '核销转化仍有漏损' : 'Redemption leakage',
      evidence: zh
        ? `核销率 ${pct(periodKpis.redemptionRate)}，漏损 ${yuan(funnel.leakageAmount)} 发生在 ${funnel.biggestLeakage}。`
        : `Redemption ${pct(periodKpis.redemptionRate)}; leak ${yuan(funnel.leakageAmount)} at ${funnel.biggestLeakage}.`,
      hypothesis: zh ? '数据支持的假设：预约摩擦或到期遗忘高于套餐吸引力问题。' : 'Hypothesis: booking friction or expiry forgetfulness exceeds offer weakness.',
    })
  }
  if (weakSku) {
    needsImprovement.push({
      title: zh ? `${weakSku.name} 下滑` : `${weakSku.name} declining`,
      evidence: weakSku.declineReason,
      hypothesis: zh ? '数据支持的假设：口味季节性或竞品替代，需套餐重组而非单纯降价。' : 'Hypothesis: seasonality or substitution; rebuild the bundle before cutting price.',
    })
  }
  if (quality.missingAdSpendMonths.length) {
    needsImprovement.push({
      title: zh ? '推广花费月份缺失' : 'Missing ad-spend months',
      evidence: quality.missingAdSpendMonths.join('、'),
      hypothesis: zh ? '数据支持的假设：ROAS 可能被低估或高估，先补录再调预算。' : 'Hypothesis: ROAS is distorted until missing months are filled.',
    })
  }
  if (!needsImprovement.length) {
    needsImprovement.push({
      title: zh ? '关注结构效应' : 'Watch mix',
      evidence: zh ? `结构效应 ${yuan(bridge.mixEffect)}。` : `Mix effect ${yuan(bridge.mixEffect)}.`,
      hypothesis: zh ? '数据支持的假设：即使总量平稳，SKU 结构偏移也会改变毛利。' : 'Hypothesis: mix shift can change margin even if totals look flat.',
    })
  }

  const actions: ActionItem[] = [
    {
      title: executiveSummary.topPriorityAction,
      why: executiveSummary.keyConcern,
      impact: 'high',
      effort: 'low',
      quadrant: '立即执行',
    },
    {
      title: zh ? '按差异桥结果调整主推 SKU' : 'Reset hero SKUs from the variance bridge',
      why: varianceNarrative[1] ?? '',
      impact: 'high',
      effort: 'high',
      quadrant: '重点规划',
    },
    {
      title: zh ? '补齐竞品两期快照并更新作战卡' : 'Refresh two-period competitor snapshots',
      why: zh ? '价格与已售变化需要带日期的观察快照才能判断动能。' : 'Price and sold-count momentum needs dated snapshots.',
      impact: 'medium',
      effort: 'low',
      quadrant: '有空优化',
    },
    {
      title: zh ? '全面重做所有平台主图' : 'Rebuild every platform hero image',
      why: zh ? '缺少点击数据支持，投入高、短期影响不确定。' : 'No click data yet; high effort and uncertain short-term impact.',
      impact: 'low',
      effort: 'high',
      quadrant: '暂缓放弃',
    },
  ]

  const nextPeriodFocus: FocusItem[] = [
    {
      goal: zh ? '堵住最大漏损环节' : 'Close the largest leak',
      targetMetric: funnel.biggestLeakage,
      targetValue: zh ? `漏损金额下降 15%（当前 ${yuan(funnel.leakageAmount)}）` : `Cut leakage 15% from ${yuan(funnel.leakageAmount)}`,
    },
    {
      goal: zh ? '稳住净贡献' : 'Hold contribution',
      targetMetric: zh ? '净贡献' : 'Net contribution',
      targetValue: yuan(Math.max(periodKpis.netContribution, baselineKpis.netContribution)),
    },
    {
      goal: zh ? '处理显著波动指标' : 'Address material swings',
      targetMetric: material[0]?.metric ?? (zh ? '售卖 GMV' : 'GMV'),
      targetValue: material[0] ? `${material[0].metric} 波动收敛到 10% 以内` : zh ? 'GMV 环比波动 <10%' : 'Keep GMV MoM within 10%',
    },
  ]

  return {
    source: 'rules',
    executiveSummary,
    varianceNarrative,
    whatWorked,
    needsImprovement,
    actions,
    nextPeriodFocus,
  }
}

export function parseStructuredDiagnosis(raw: unknown): StructuredDiagnosis | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Record<string, unknown>
  const summary = data.executiveSummary
  if (!summary || typeof summary !== 'object') return null
  const exec = summary as Record<string, unknown>
  if (typeof exec.situation !== 'string') return null
  const asInsights = (value: unknown): InsightRow[] =>
    Array.isArray(value)
      ? value.map((item) => {
          if (typeof item === 'string') return { title: item, evidence: item, hypothesis: '' }
          const row = item as Record<string, unknown>
          return {
            title: String(row.title ?? ''),
            evidence: String(row.evidence ?? ''),
            hypothesis: String(row.hypothesis ?? ''),
          }
        })
      : []
  const asActions = (value: unknown): ActionItem[] =>
    Array.isArray(value)
      ? value.map((item) => {
          const row = (item ?? {}) as Record<string, unknown>
          const impact = (['high', 'medium', 'low'] as const).includes(row.impact as ImpactLevel)
            ? (row.impact as ImpactLevel)
            : 'medium'
          const effort = (['high', 'medium', 'low'] as const).includes(row.effort as EffortLevel)
            ? (row.effort as EffortLevel)
            : 'medium'
          return {
            title: String(row.title ?? ''),
            why: String(row.why ?? ''),
            impact,
            effort,
            quadrant: actionQuadrant(impact, effort),
          }
        })
      : []
  return {
    source: 'ai',
    executiveSummary: {
      situation: String(exec.situation ?? ''),
      headlineMetricChange: String(exec.headlineMetricChange ?? ''),
      keyWin: String(exec.keyWin ?? ''),
      keyConcern: String(exec.keyConcern ?? ''),
      topPriorityAction: String(exec.topPriorityAction ?? ''),
    },
    varianceNarrative: Array.isArray(data.varianceNarrative) ? data.varianceNarrative.map(String) : [],
    whatWorked: asInsights(data.whatWorked),
    needsImprovement: asInsights(data.needsImprovement),
    actions: asActions(data.actions),
    nextPeriodFocus: Array.isArray(data.nextPeriodFocus)
      ? data.nextPeriodFocus.map((item) => {
          const row = (item ?? {}) as Record<string, unknown>
          return {
            goal: String(row.goal ?? ''),
            targetMetric: String(row.targetMetric ?? ''),
            targetValue: String(row.targetValue ?? ''),
          }
        })
      : [],
  }
}

export function buildDiagnosisBundle(input: {
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
  aliases: ProductAlias[]
  competitors: Competitor[]
  observations: CompetitorObservation[]
  quality: DataQualityReport
  analytics: AnalyticsResult
  month: string
  platform: Platform | 'all'
  lang: Lang
  demoMode: boolean
  ourStore?: Partial<OurStorePublic> | null
  startDate?: string
  endDate?: string
  baselineStart?: string
  baselineEnd?: string
  currentLabel?: string
  baselineLabel?: string
}): DiagnosisBundle {
  const months = input.analytics.months
  const currentMonth = input.month !== 'all' ? input.month : (months[months.length - 1] ?? '')
  const baselineMonth = currentMonth ? previousMonth(currentMonth) : ''
  const allData = !input.startDate && !input.endDate && input.month === 'all'
  const current = allData
    ? input.analytics
    : computeAnalytics(input.records, input.adSpend, input.aliases, {
        month: input.startDate ? undefined : currentMonth || 'all',
        platform: input.platform,
        startDate: input.startDate,
        endDate: input.endDate,
      })
  const inferredBaselineStart = allData && months[0] ? `${Number(months[months.length - 1]?.slice(0, 4) ?? '2026') - 1}-01-01` : input.baselineStart
  const inferredBaselineEnd = allData ? `${Number(months[months.length - 1]?.slice(0, 4) ?? '2026') - 1}-12-31` : input.baselineEnd
  const baseline = computeAnalytics(input.records, input.adSpend, input.aliases, {
    month: inferredBaselineStart ? undefined : baselineMonth || 'all',
    platform: input.platform,
    startDate: inferredBaselineStart,
    endDate: inferredBaselineEnd,
  })
  const ourStore = buildOurStorePublic(input.analytics, input.ourStore, input.demoMode)
  const deals = enrichCompetitors(input.competitors, input.observations, ourStore, input.analytics.kpis.aov)
  const matrix = buildComparisonMatrix(ourStore, deals, input.analytics.kpis.aov)
  const bridge = decomposeRevenueVariance(
    baseline.skus.map((sku) => ({ key: sku.name, quantity: sku.soldCount, revenue: sku.gmv })),
    current.skus.map((sku) => ({ key: sku.name, quantity: sku.soldCount, revenue: sku.gmv })),
    input.baselineLabel || (inferredBaselineStart && inferredBaselineEnd ? `${inferredBaselineStart} ~ ${inferredBaselineEnd}` : baselineMonth) || '基准期',
    input.currentLabel || (input.startDate && input.endDate ? `${input.startDate} – ${input.endDate}` : allData ? '全部数据' : currentMonth) || '本期',
  )
  const waterfall = buildMarginWaterfall(current.kpis, baseline.kpis)
  const funnel = buildFunnelDropoff(current.kpis)
  const efficiency = buildEfficiencyPoints(current, (platform) => platform)
  const keyMetrics = buildKeyMetrics(current.kpis, baseline.kpis, true)
  const partial = {
    currentMonth: input.currentLabel || (input.startDate && input.endDate ? `${input.startDate} – ${input.endDate}` : allData ? '全部数据' : currentMonth),
    baselineMonth: input.baselineLabel || (inferredBaselineStart && inferredBaselineEnd ? `${inferredBaselineStart} ~ ${inferredBaselineEnd}` : baselineMonth),
    current,
    baseline,
    periodKpis: current.kpis,
    baselineKpis: baseline.kpis,
    bridge,
    waterfall,
    funnel,
    efficiency,
    keyMetrics,
    matrix,
    ourStore,
  }
  return {
    ...partial,
    diagnosis: buildRuleBasedDiagnosis(partial, input.quality, input.lang),
  }
}

export function diagnosisPayload(bundle: DiagnosisBundle, quality: DataQualityReport): Record<string, unknown> {
  return {
    currentMonth: bundle.currentMonth,
    baselineMonth: bundle.baselineMonth,
    kpis: bundle.periodKpis,
    baselineKpis: bundle.baselineKpis,
    bridge: bundle.bridge,
    waterfall: bundle.waterfall,
    funnel: bundle.funnel,
    keyMetrics: bundle.keyMetrics,
    platforms: bundle.current.platforms,
    decliningSkus: bundle.current.decliningSkus.map((sku) => sku.name),
    competitorBrief: buildRuleBasedCompetitorBrief(bundle.ourStore, []),
    qualityWarnings: quality.warnings,
    ruleDiagnosis: bundle.diagnosis,
  }
}
