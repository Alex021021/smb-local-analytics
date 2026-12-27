import type {
  AnalyticsResult,
  Competitor,
  CompetitorObservation,
  DataQualityReport,
  KpiDelta,
  Lang,
  MonthlyPoint,
  PlatformPnL,
  SkuStat,
} from '../types'
import { platformLabel } from '../i18n'
import {
  actionPriority,
  type StructuredDiagnosis,
} from './consultant'
import { markdownToDiagnosisSections, stripMarkdownSyntax } from './markdown'
import { competitorObservationDeltas } from './competitors'
import type { DiagnosisBundle } from './diagnosis'
import { deltaTone } from './delta'
import { pct, yuan } from './money'
import { previousMonth } from './dates'

export interface MomChange {
  gmv: number | null
  verifiedRevenue: number | null
  netContribution: number | null
  adSpend: number | null
  roas: number | null
}

export interface ReportKpiCard {
  key: string
  label: string
  value: string
  hint?: string
  mom: number | null
  tone?: 'good' | 'bad' | 'neutral'
}

export interface MonthlyTrendPoint extends MonthlyPoint {
  roas: number
}

export interface PlatformChartRow {
  name: string
  gmv: number
  netReceivable: number
  feesAndAds: number
  platformFees: number
  adSpend: number
}

export interface SkuChartRow {
  name: string
  verifiedRevenue: number
  momGrowth: number | null
  declining: boolean
  abc: SkuStat['abc']
  fill: string
}

export interface DiagnosisWorkbookSheet {
  name: string
  headers: string[]
  rows: Array<Array<string | number>>
}

function ratioChange(current: number, previous: number): number | null {
  if (!previous) return current ? 1 : null
  return (current - previous) / previous
}

export function monthlyTrend(monthly: MonthlyPoint[]): MonthlyTrendPoint[] {
  return monthly.map((point) => ({
    ...point,
    roas: point.adSpend ? point.verifiedRevenue / point.adSpend : 0,
  }))
}

export function computeMomChange(monthly: MonthlyPoint[], selectedMonth?: string): MomChange {
  const series = [...monthly].sort((a, b) => a.month.localeCompare(b.month))
  if (!series.length) {
    return { gmv: null, verifiedRevenue: null, netContribution: null, adSpend: null, roas: null }
  }
  const currentMonth =
    selectedMonth && selectedMonth !== 'all' ? selectedMonth : series[series.length - 1]?.month
  const current = series.find((item) => item.month === currentMonth) ?? series[series.length - 1]
  const prevMonth = currentMonth ? previousMonth(currentMonth) : ''
  const previous = series.find((item) => item.month === prevMonth)
  if (!current || !previous) {
    return { gmv: null, verifiedRevenue: null, netContribution: null, adSpend: null, roas: null }
  }
  const currentRoas = current.adSpend ? current.verifiedRevenue / current.adSpend : 0
  const previousRoas = previous.adSpend ? previous.verifiedRevenue / previous.adSpend : 0
  return {
    gmv: ratioChange(current.gmv, previous.gmv),
    verifiedRevenue: ratioChange(current.verifiedRevenue, previous.verifiedRevenue),
    netContribution: ratioChange(current.netContribution, previous.netContribution),
    adSpend: ratioChange(current.adSpend, previous.adSpend),
    roas: ratioChange(currentRoas, previousRoas),
  }
}

export function formatMom(value: number | null, lang: Lang): string {
  if (value == null) return lang === 'zh' ? '对比 —' : 'vs —'
  const sign = value > 0 ? '+' : ''
  return `${lang === 'zh' ? '对比' : 'vs'} ${sign}${pct(value)}`
}

export function deltasToMom(deltas: KpiDelta): MomChange {
  return {
    gmv: deltas.gmv,
    verifiedRevenue: deltas.verifiedRevenue,
    netContribution: deltas.netContribution,
    adSpend: deltas.adSpend,
    roas: deltas.roas,
  }
}

export function buildKpiCards(analytics: AnalyticsResult, mom: MomChange, lang: Lang): ReportKpiCard[] {
  const { kpis } = analytics
  const zh = lang === 'zh'
  return [
    { key: 'gmv', label: zh ? '售卖金额 GMV' : 'GMV', value: yuan(kpis.gmv), mom: mom.gmv, hint: `${kpis.soldCount} ${zh ? '单' : 'orders'}` },
    { key: 'verified', label: zh ? '核销收入' : 'Verified revenue', value: yuan(kpis.verifiedRevenue), mom: mom.verifiedRevenue, hint: pct(kpis.redemptionRate) },
    { key: 'contribution', label: zh ? '净贡献' : 'Net contribution', value: yuan(kpis.netContribution), mom: mom.netContribution, hint: `ROI ${kpis.roi.toFixed(2)}` },
    { key: 'adSpend', label: zh ? '推广花费' : 'Ad spend', value: yuan(kpis.adSpend), mom: mom.adSpend, hint: pct(kpis.adSpendRatio), tone: kpis.adSpendRatio > 0.25 ? 'bad' : 'neutral' },
    { key: 'roas', label: 'ROAS', value: kpis.roas.toFixed(2), mom: mom.roas, hint: `ROI ${kpis.roi.toFixed(2)}`, tone: kpis.roas >= 2 ? 'good' : 'bad' },
    { key: 'redemption', label: zh ? '核销率' : 'Redemption', value: pct(kpis.redemptionRate), mom: analytics.deltas.redemptionRate, tone: kpis.redemptionRate >= 0.75 ? 'good' : 'bad' },
    { key: 'refund', label: zh ? '退款率' : 'Refund rate', value: pct(kpis.refundRate), mom: analytics.deltas.refundRate, tone: kpis.refundRate > 0.1 ? 'bad' : 'good' },
    { key: 'aov', label: zh ? '客单价' : 'AOV', value: yuan(kpis.aov), mom: analytics.deltas.aov, hint: `${zh ? '抽佣率' : 'Take rate'} ${pct(kpis.takeRate)}` },
  ]
}

export function platformChartRows(platforms: PlatformPnL[], lang: Lang): PlatformChartRow[] {
  return platforms.map((item) => ({
    name: platformLabel(item.platform, lang),
    gmv: item.gmv,
    netReceivable: item.netReceivable,
    feesAndAds: item.platformFees + item.adSpend,
    platformFees: item.platformFees,
    adSpend: item.adSpend,
  }))
}

export function skuChartRows(skus: SkuStat[], limit = 8): SkuChartRow[] {
  const top = skus.slice(0, limit)
  const declining = skus.filter((sku) => sku.declining && !top.some((item) => item.name === sku.name))
  return [...top, ...declining].map((sku) => ({
    name: sku.name,
    verifiedRevenue: sku.verifiedRevenue,
    momGrowth: sku.momGrowth,
    declining: sku.declining,
    abc: sku.abc,
    fill: skuChartFill(sku.momGrowth, sku.declining),
  }))
}

export function skuChartFill(momGrowth: number | null, declining = false): string {
  const tone = deltaTone(momGrowth)
  if (tone === 'good') return '#2f6f4e'
  if (tone === 'bad' || declining) return '#b42318'
  return '#6f675c'
}

export function skuAlertRows(skus: SkuStat[]): SkuStat[] {
  const top = skus.slice(0, 8)
  const declining = skus.filter((sku) => sku.declining && !top.some((item) => item.name === sku.name))
  return [...top, ...declining]
}

export function competitorRows(
  competitors: Competitor[],
  observations: CompetitorObservation[],
  aov: number,
): Array<{
  date: string
  competitor: string
  dealName: string
  groupBuyPrice: number
  discountPct: number
  soldCount: number
  aov: number
  priceDelta: number | null
  discountDelta: number | null
  soldDelta: number | null
  ratingDelta: number | null
  reviewDelta: number | null
  vsAov: number
}> {
  const deltas = new Map(competitorObservationDeltas(observations, aov).map((item) => [item.id, item]))
  return [...observations]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)
    .map((item) => {
      const delta = deltas.get(item.id)
      return {
        date: item.date,
        competitor: competitors.find((entry) => entry.id === item.competitorId)?.name ?? item.competitorId,
        dealName: item.dealName,
        groupBuyPrice: item.groupBuyPrice,
        discountPct: item.discountPct,
        soldCount: item.soldCount,
        aov,
        priceDelta: delta?.priceDelta ?? null,
        discountDelta: delta?.discountDelta ?? null,
        soldDelta: delta?.soldDelta ?? null,
        ratingDelta: delta?.ratingDelta ?? null,
        reviewDelta: delta?.reviewDelta ?? null,
        vsAov: delta?.vsAov ?? item.groupBuyPrice - aov,
      }
    })
}

export function structuredDiagnosisFromMarkdown(markdown: string, lang: Lang): StructuredDiagnosis {
  const sections = markdownToDiagnosisSections(markdown)
  const title = sections[0]?.title || (lang === 'zh' ? 'AI 经营诊断' : 'AI diagnosis')
  const intro = sections[0]?.paragraphs[0] ?? ''
  const findings: string[] = []
  const actions: StructuredDiagnosis['actions'] = []
  const quality: string[] = []
  const extraSections: StructuredDiagnosis['extraSections'] = []

  sections.forEach((section, index) => {
    const items = [
      ...section.items.map(stripMarkdownSyntax),
      ...section.paragraphs.filter((_, paragraphIndex) => !(index === 0 && paragraphIndex === 0)).map(stripMarkdownSyntax),
    ].filter(Boolean)
    if (section.kind === 'actions') {
      actions.push(...items.map((text) => ({ text, priority: actionPriority(text) })))
      return
    }
    if (section.kind === 'quality') {
      quality.push(...items)
      return
    }
    if (section.kind === 'findings' || index === 0) {
      findings.push(...items)
      return
    }
    extraSections.push({
      title: section.title || (lang === 'zh' ? '补充说明' : 'Notes'),
      items,
      paragraphs: [],
      tables: section.tables,
    })
  })

  return {
    source: 'ai',
    title: stripMarkdownSyntax(title),
    intro: stripMarkdownSyntax(intro),
    findings: findings.length ? findings : [stripMarkdownSyntax(markdown)].filter(Boolean),
    actions,
    quality,
    extraSections,
  }
}

export function formatKpiSheetRows(analytics: AnalyticsResult, lang: Lang): Array<Array<string | number>> {
  const { kpis } = analytics
  const zh = lang === 'zh'
  return [
    [zh ? '售卖金额 GMV' : 'GMV', kpis.gmv],
    [zh ? '核销收入' : 'Verified revenue', kpis.verifiedRevenue],
    [zh ? '商家实收' : 'Net receivable', kpis.netReceivable],
    [zh ? '平台费用' : 'Platform fees', kpis.platformFees],
    [zh ? '达人佣金' : 'Creator commission', kpis.creatorCommissions],
    [zh ? '推广花费' : 'Ad spend', kpis.adSpend],
    [zh ? '退款' : 'Refunds', kpis.refunds],
    [zh ? '净贡献' : 'Net contribution', kpis.netContribution],
    [zh ? '核销率' : 'Redemption rate', kpis.redemptionRate],
    [zh ? '退款率' : 'Refund rate', kpis.refundRate],
    [zh ? '抽佣率' : 'Take rate', kpis.takeRate],
    ['ROAS', Number(kpis.roas.toFixed(2))],
    ['ROI', Number(kpis.roi.toFixed(2))],
    [zh ? '客单价' : 'AOV', kpis.aov],
  ]
}

export function buildDiagnosisWorkbookSheets(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  diagnosis: StructuredDiagnosis,
  lang: Lang,
  period?: { current: string; baseline: string; preset?: string },
  bundle?: DiagnosisBundle,
): DiagnosisWorkbookSheet[] {
  const zh = lang === 'zh'
  const periodRows: Array<Array<string | number>> = period
    ? [
        [zh ? '当前周期' : 'Current period', period.current],
        [zh ? '对比基期' : 'Baseline period', period.baseline],
        [zh ? '快捷周期' : 'Preset', period.preset ?? ''],
      ]
    : []
  return [
    {
      name: '经营总览_KPI',
      headers: [zh ? '指标' : 'Metric', zh ? '数值' : 'Value'],
      rows: [...periodRows, ...formatKpiSheetRows(analytics, lang)],
    },
    {
      name: '平台对账对比',
      headers: zh
        ? ['平台', 'GMV', '核销收入', '商家实收', '平台费用', '推广花费', '净贡献', '核销率', '退款率', '抽佣率', 'ROAS']
        : ['Platform', 'GMV', 'Verified', 'Net receivable', 'Fees', 'Ad spend', 'Contribution', 'Redemption', 'Refund', 'Take rate', 'ROAS'],
      rows: analytics.platforms.map((item) => [
        platformLabel(item.platform, lang),
        item.gmv,
        item.verifiedRevenue,
        item.netReceivable,
        item.platformFees,
        item.adSpend,
        item.netContribution,
        item.redemptionRate,
        item.refundRate,
        item.takeRate,
        Number(item.roas.toFixed(2)),
      ]),
    },
    {
      name: '商品SKU明细',
      headers: zh
        ? ['SKU', 'ABC', '核销收入', '份额', '环比', '预警']
        : ['SKU', 'ABC', 'Verified', 'Share', 'MoM', 'Alert'],
      rows: analytics.skus.map((sku) => [
        sku.name,
        sku.abc,
        sku.verifiedRevenue,
        sku.share,
        sku.momGrowth == null ? '' : sku.momGrowth,
        sku.declineReason || '',
      ]),
    },
    {
      name: '诊断与优化行动',
      headers: zh ? ['类型', '优先级', '内容'] : ['Type', 'Priority', 'Content'],
      rows: [
        [zh ? '标题' : 'Title', '', diagnosis.title],
        [zh ? '说明' : 'Intro', '', diagnosis.intro],
        ...diagnosis.findings.map((item) => [zh ? '核心结论' : 'Finding', '', item]),
        ...diagnosis.actions.map((item) => [zh ? '下月行动' : 'Action', item.priority, item.text]),
        ...diagnosis.quality.map((item) => [zh ? '数据质量' : 'Quality', '', item]),
        ...diagnosis.extraSections.flatMap((section) => [
          ...[...section.paragraphs, ...section.items].map((item) => [section.title, '', item]),
          ...(section.tables ?? []).flatMap((table) =>
            table.rows.map((row) => [section.title, '', `${table.headers.join(' / ')}: ${row.join(' / ')}`]),
          ),
        ]),
        [zh ? '数据质量摘要' : 'Quality summary', '', zh
          ? `去重 ${quality.duplicatesRemoved}，美团公式异常 ${quality.meituanAnomalies.length}`
          : `Duplicates ${quality.duplicatesRemoved}, Meituan issues ${quality.meituanAnomalies.length}`],
      ],
    },
    {
      name: '差异桥_Variance Bridge',
      headers: ['驱动因素', '金额变化', '占总变动%', '累计'],
      rows: bundle
        ? [
            [bundle.bridge.baselineLabel, bundle.bridge.baselineRevenue, '', bundle.bridge.baselineRevenue],
            ...bundle.bridge.drivers.map((driver) => [driver.name, driver.amount, driver.shareOfVariance, driver.cumulative]),
            [bundle.bridge.currentLabel, bundle.bridge.currentRevenue, '', bundle.bridge.currentRevenue],
            ['核对', bundle.bridge.reconciled ? '通过' : '未通过', '', ''],
          ]
        : [],
    },
    {
      name: '利润瀑布_Margin Waterfall',
      headers: ['步骤', '本期金额', '基准期金额'],
      rows: bundle
        ? bundle.waterfall.current.map((step, index) => [step.name, step.amount, bundle.waterfall.baseline[index]?.amount ?? ''])
        : [],
    },
    {
      name: '竞品对比矩阵_Competitor Matrix',
      headers: bundle ? ['指标', ...bundle.matrix.columns] : ['指标'],
      rows: bundle
        ? bundle.matrix.rows.map((row, rowIndex) => [
            row,
            ...bundle.matrix.columns.map((_, colIndex) => {
              const cell = bundle.matrix.cells[rowIndex]?.[colIndex]
              return cell ? `${cell.display} · ${cell.badge}` : ''
            }),
          ])
        : [],
    },
    {
      name: '行动优先级_Action Matrix',
      headers: ['动作', '原因', '影响', '投入', '象限'],
      rows: bundle
        ? bundle.diagnosis.actions.map((action) => [action.title, action.why, action.impact, action.effort, action.quadrant])
        : diagnosis.actions.map((action) => [action.text, '', action.priority, '', '']),
    },
  ]
}

export function displayNumber(value: number, kind: 'yuan' | 'pct' | 'ratio' | 'int' = 'yuan'): string {
  if (kind === 'pct') return pct(value)
  if (kind === 'ratio') return value.toFixed(2)
  if (kind === 'int') return String(Math.round(value))
  return yuan(value)
}
