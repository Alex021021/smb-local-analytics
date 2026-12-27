import type { AnalyticsResult, DataQualityReport, Lang, NormalizedRecord } from '../types'
import type { StructuredDiagnosis } from './consultant'
import type { DiagnosisBundle } from './diagnosis'
import { downloadWorkbook, workbookBufferFromSheets } from './excel'
import { pct, yuan } from './money'
import { buildDiagnosisWorkbookSheets } from './report'

export function downloadText(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function buildMarkdownReport(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  consultantMarkdown: string,
  period?: { current: string; baseline: string; preset?: string },
): string {
  const lines = [
    consultantMarkdown,
    '',
    period ? `## 统计周期 / Period` : '',
    period ? `- 当前周期 / Current: ${period.current}` : '',
    period ? `- 对比基期 / Baseline: ${period.baseline}` : '',
    period?.preset ? `- 快捷周期 / Preset: ${period.preset}` : '',
    period ? '' : '',
    '## KPI 明细 / KPI details',
    '',
    `| 指标 | 数值 |`,
    `| --- | --- |`,
    `| GMV | ${yuan(analytics.kpis.gmv)} |`,
    `| 核销收入 | ${yuan(analytics.kpis.verifiedRevenue)} |`,
    `| 商家实收 | ${yuan(analytics.kpis.netReceivable)} |`,
    `| 平台费用 | ${yuan(analytics.kpis.platformFees)} |`,
    `| 达人佣金 | ${yuan(analytics.kpis.creatorCommissions)} |`,
    `| 推广花费 | ${yuan(analytics.kpis.adSpend)} |`,
    `| 退款 | ${yuan(analytics.kpis.refunds)} |`,
    `| 净贡献 | ${yuan(analytics.kpis.netContribution)} |`,
    `| 核销率 | ${pct(analytics.kpis.redemptionRate)} |`,
    `| 退款率 | ${pct(analytics.kpis.refundRate)} |`,
    `| 抽佣率 | ${pct(analytics.kpis.takeRate)} |`,
    `| ROAS | ${analytics.kpis.roas.toFixed(2)} |`,
    `| 客单价 | ${yuan(analytics.kpis.aov)} |`,
    '',
    '## Data quality checks',
    '',
    `- 去重 ${quality.duplicatesRemoved}`,
    `- 美团公式异常 ${quality.meituanAnomalies.length}`,
    `- 缺失推广月份 ${quality.missingAdSpendMonths.join(', ') || '无'}`,
  ]
  return lines.join('\n')
}

export function diagnosisWorkbookBuffer(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  diagnosis: StructuredDiagnosis,
  lang: Lang,
  period?: { current: string; baseline: string; preset?: string },
  bundle?: DiagnosisBundle,
): ArrayBuffer {
  return workbookBufferFromSheets(buildDiagnosisWorkbookSheets(analytics, quality, diagnosis, lang, period, bundle))
}

export function exportDiagnosisExcel(
  analytics: AnalyticsResult,
  quality: DataQualityReport,
  diagnosis: StructuredDiagnosis,
  lang: Lang,
  period?: { current: string; baseline: string; preset?: string },
  bundle?: DiagnosisBundle,
): void {
  downloadWorkbook(
    'smb-diagnosis-report.xlsx',
    buildDiagnosisWorkbookSheets(analytics, quality, diagnosis, lang, period, bundle),
  )
}

export function exportNormalizedExcel(records: NormalizedRecord[]): void {
  downloadWorkbook('smb-normalized-records.xlsx', [
    {
      name: 'records',
      headers: [
        'platform',
        'orderId',
        'couponCode',
        'productName',
        'aliasName',
        'status',
        'soldAmount',
        'verifiedAmount',
        'netReceivable',
        'platformFee',
        'month',
        'verifiedAt',
      ],
      rows: records.map((record) => [
        record.platform,
        record.orderId,
        record.couponCode,
        record.productName,
        record.aliasName,
        record.status,
        record.soldAmount,
        record.verifiedAmount,
        record.netReceivable,
        record.platformFee,
        record.month,
        record.verifiedAt,
      ]),
    },
  ])
}
