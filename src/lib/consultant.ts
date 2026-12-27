import type { AnalyticsResult, Competitor, CompetitorObservation, DataQualityReport, Lang } from '../types'
import { platformLabel } from '../i18n'
import { pct, yuan } from './money'

export type ActionPriority = 'high' | 'medium' | 'low'

export interface DiagnosisAction {
  text: string
  priority: ActionPriority
}

export interface StructuredDiagnosis {
  source: 'rules' | 'ai'
  title: string
  intro: string
  findings: string[]
  actions: DiagnosisAction[]
  quality: string[]
  extraSections: {
    title: string
    items: string[]
    paragraphs: string[]
    tables?: { headers: string[]; rows: string[][] }[]
  }[]
}

function actionPriority(text: string): ActionPriority {
  if (/偏低|偏高|异常|下滑|先处理|soft|elevated|high|rebuild|pause|补录|收紧/.test(text)) return 'high'
  if (/补充|对照|测试|检查|抽检|compare|add |keep sampling/.test(text)) return 'medium'
  return 'low'
}

export function buildStructuredRuleDiagnosis(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  competitors: Competitor[],
  observations: CompetitorObservation[],
  lang: Lang,
  period?: { current: string; baseline: string; preset?: string },
): StructuredDiagnosis {
  const { kpis } = analytics
  const zh = lang === 'zh'
  const top = analytics.skus[0]
  const weak = analytics.decliningSkus[0]
  const bestPlatform = [...analytics.platforms].sort((a, b) => b.netContribution - a.netContribution)[0]
  const worstTake = [...analytics.platforms].sort((a, b) => b.takeRate - a.takeRate)[0]
  const latestObs = [...observations].sort((a, b) => b.date.localeCompare(a.date))[0]
  const rival = competitors.find((item) => item.id === latestObs?.competitorId)

  const findings = zh
    ? [
        period
          ? `统计周期 ${period.current}，对比基期 ${period.baseline}${period.preset ? `（${period.preset}）` : ''}。`
          : '',
        `售卖 GMV ${yuan(kpis.gmv)}，核销收入 ${yuan(kpis.verifiedRevenue)}，商家实收 ${yuan(kpis.netReceivable)}。`,
        `核销率 ${pct(kpis.redemptionRate)}，退款率 ${pct(kpis.refundRate)}，抽佣率 ${pct(kpis.takeRate)}。`,
        `推广花费 ${yuan(kpis.adSpend)}，推广费率 ${pct(kpis.adSpendRatio)}，ROAS ${kpis.roas.toFixed(2)}，净贡献 ${yuan(kpis.netContribution)}。`,
        bestPlatform
          ? `净贡献最高平台：${platformLabel(bestPlatform.platform, 'zh')}（${yuan(bestPlatform.netContribution)}）。`
          : '暂无平台拆分。',
        top ? `头部品 ${top.name} 贡献核销 ${yuan(top.verifiedRevenue)}，ABC=${top.abc}。` : '',
        weak ? `下滑预警：${weak.name}，${weak.declineReason}。` : '未发现显著下滑 SKU。',
      ]
    : [
        period
          ? `Period ${period.current}, baseline ${period.baseline}${period.preset ? ` (${period.preset})` : ''}.`
          : '',
        `GMV ${yuan(kpis.gmv)}, verified ${yuan(kpis.verifiedRevenue)}, net receivable ${yuan(kpis.netReceivable)}.`,
        `Redemption ${pct(kpis.redemptionRate)}, refund ${pct(kpis.refundRate)}, take rate ${pct(kpis.takeRate)}.`,
        `Ad spend ${yuan(kpis.adSpend)}, ad ratio ${pct(kpis.adSpendRatio)}, ROAS ${kpis.roas.toFixed(2)}, contribution ${yuan(kpis.netContribution)}.`,
        bestPlatform
          ? `Best contribution platform: ${platformLabel(bestPlatform.platform, 'en')} (${yuan(bestPlatform.netContribution)}).`
          : '',
        top ? `Top SKU ${top.name} verified ${yuan(top.verifiedRevenue)}, class ${top.abc}.` : '',
        weak ? `Decline alert: ${weak.name}, ${weak.declineReason}.` : 'No sharp SKU decline detected.',
      ]

  const actionTexts = zh
    ? [
        kpis.redemptionRate < 0.75
          ? '核销率偏低：核销前提醒、到期前 48 小时短信/企微触达，检查套餐是否难预约。'
          : '核销率健康：保持现有履约节奏，把资源倾斜到高核销套餐。',
        kpis.refundRate > 0.1
          ? '退款率偏高：复盘差评关键词，收紧高峰时段供给，避免超售。'
          : '退款可控：继续抽检核销异常单。',
        kpis.adSpendRatio > 0.25
          ? '推广费率偏高：暂停 ROAS 低于 2 的计划，把预算集中到 A 类 SKU。'
          : '推广费率可控：用小预算测试新客词，保留高 ROAS 计划。',
        worstTake
          ? `${platformLabel(worstTake.platform, 'zh')} 抽佣率 ${pct(worstTake.takeRate)}，核对应补贴与佣金是否重复计提。`
          : '',
        weak ? `针对 ${weak.name} 做套餐重组或限时加赠，避免连续第三个月下滑。` : '维持 A 类 SKU 库存与出杯速度。',
        quality.meituanAnomalies.length
          ? `先处理 ${quality.meituanAnomalies.length} 条美团平衡公式异常，再对外汇报利润。`
          : '美团平衡公式检查通过或暂无美团结算表。',
        quality.missingAdSpendMonths.length
          ? `补录推广花费：${quality.missingAdSpendMonths.join('、')}。`
          : '推广花费月份齐全。',
        rival && latestObs
          ? `竞品 ${rival.name} 最近套餐「${latestObs.dealName}」团购价 ${yuan(latestObs.groupBuyPrice)}，折扣 ${latestObs.discountPct.toFixed(1)}%。对照自有客单价 ${yuan(kpis.aov)}，避免无利润跟价。`
          : '补充 1-2 条竞品观察后再做价格带决策。',
      ]
    : [
        kpis.redemptionRate < 0.75
          ? 'Redemption is soft: remind unused vouchers 48h before expiry and check booking friction.'
          : 'Redemption is healthy: keep fulfillment steady and push high-redeem SKUs.',
        kpis.refundRate > 0.1
          ? 'Refunds are elevated: review peak-hour capacity and recent complaints.'
          : 'Refunds are contained: keep sampling exception tickets.',
        kpis.adSpendRatio > 0.25
          ? 'Ad ratio is high: pause plans with ROAS below 2 and concentrate budget on class-A SKUs.'
          : 'Ad ratio is contained: keep high-ROAS plans and test new-customer terms with a small budget.',
        weak ? `Rebuild or bundle ${weak.name} before a third declining month.` : 'Protect class-A inventory and throughput.',
        rival && latestObs
          ? `Competitor ${rival.name} lists ${latestObs.dealName} at ${yuan(latestObs.groupBuyPrice)}. Compare with AOV ${yuan(kpis.aov)} before matching price.`
          : 'Add competitor observations before changing the price ladder.',
      ]

  const qualityNotes = zh
    ? [
        `去重 ${quality.duplicatesRemoved} 条，退款更新 ${quality.refundUpdatesApplied} 条，长 ID 保留 ${quality.longIdsPreserved} 条。`,
      ]
    : [
        `Duplicates removed ${quality.duplicatesRemoved}, refund updates ${quality.refundUpdatesApplied}, long IDs preserved ${quality.longIdsPreserved}.`,
      ]

  return {
    source: 'rules',
    title: zh ? '月度经营诊断（规则引擎）' : 'Monthly diagnosis (rule engine)',
    intro: zh
      ? '本报告由本地确定性指标生成，未调用大模型，也不做二次算术。'
      : 'Generated locally from deterministic KPIs. No LLM arithmetic was used.',
    findings: findings.filter(Boolean),
    actions: actionTexts.filter(Boolean).map((text) => ({ text, priority: actionPriority(text) })),
    quality: qualityNotes,
    extraSections: [],
  }
}

export function structuredDiagnosisToMarkdown(diagnosis: StructuredDiagnosis, lang: Lang): string {
  const zh = lang === 'zh'
  const lines = [
    `# ${diagnosis.title}`,
    '',
    diagnosis.intro,
    '',
    zh ? '## 核心结论' : '## Findings',
    ...diagnosis.findings.map((item) => `- ${item}`),
    '',
    zh ? '## 下月行动清单' : '## Next-month checklist',
    ...diagnosis.actions.map((item) => `- ${item.text}`),
  ]
  if (diagnosis.quality.length) {
    lines.push('', zh ? '## 数据质量' : '## Data quality', ...diagnosis.quality.map((item) => `- ${item}`))
  }
  for (const section of diagnosis.extraSections) {
    lines.push('', `## ${section.title}`, ...section.paragraphs, ...section.items.map((item) => `- ${item}`))
  }
  return lines.filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n')
}

export function buildRuleBasedReport(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  competitors: Competitor[],
  observations: CompetitorObservation[],
  lang: Lang,
  period?: { current: string; baseline: string; preset?: string },
): string {
  return structuredDiagnosisToMarkdown(
    buildStructuredRuleDiagnosis(analytics, quality, competitors, observations, lang, period),
    lang,
  )
}

export function diagnosisPrompt(summary: unknown, competitorContext: unknown, lang: Lang): string {
  return [
    lang === 'zh'
      ? '你是本地生活门店经营顾问。只根据给定 JSON 指标写诊断，禁止重新计算或编造数字。输出 Markdown，包含：核心结论、平台对比、SKU 建议、竞品对照、下月行动清单。'
      : 'You are a local-store consultant. Use only the given JSON metrics. Do not recompute numbers. Return Markdown with findings, platform comparison, SKU advice, competitor notes, and a next-month checklist.',
    '',
    JSON.stringify({ summary, competitorContext }, null, 2),
  ].join('\n')
}

export function mappingPrompt(headers: string[], sampleRows: unknown[]): string {
  return [
    'Map spreadsheet headers to canonical fields. Return JSON only with keys: platform, mapping, centsToYuan.',
    'platform must be one of douyin, meituan, dianping, xiaohongshu, redemption, adspend, unknown.',
    'mapping values must be exact header strings from the input.',
    JSON.stringify({ headers, sampleRows }),
  ].join('\n')
}

export function visionPrompt(): string {
  return [
    'Extract a competitor deal from the screenshot. Return JSON only with keys:',
    'dealName, originalPrice, groupBuyPrice, discountPct, soldCount, rating, reviewCount, promos.',
    'Use numbers for prices and counts. If a field is missing, use 0 or empty string.',
  ].join(' ')
}

export { actionPriority }
