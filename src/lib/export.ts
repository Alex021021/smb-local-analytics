import type { AnalyticsResult, DataQualityReport, NormalizedRecord } from '../types'
import type { DiagnosisBundle } from './diagnosis'
import { downloadWorkbook, workbookBufferFromSheets, type WorkbookSheet } from './excel'
import { pct, yuan } from './money'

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
): string {
  const lines = [
    consultantMarkdown,
    '',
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

export function buildDiagnosisWorkbookSheets(
  analytics: AnalyticsResult,
  bundle: DiagnosisBundle,
): WorkbookSheet[] {
  return [
    {
      name: 'KPI总览',
      headers: ['指标', '本期', '基准期', '变化'],
      rows: bundle.keyMetrics.map((row) => [row.metric, row.current, row.baseline, row.changeLabel]),
    },
    {
      name: '平台损益',
      headers: ['平台', 'GMV', '核销', '实收', '净贡献', 'ROAS', '抽佣率'],
      rows: analytics.platforms.map((item) => [
        item.platform,
        item.gmv,
        item.verifiedRevenue,
        item.netReceivable,
        item.netContribution,
        item.roas,
        item.takeRate,
      ]),
    },
    {
      name: '商品SKU',
      headers: ['SKU', 'ABC', '核销', '份额', '环比'],
      rows: analytics.skus.map((sku) => [sku.name, sku.abc, sku.verifiedRevenue, sku.share, sku.momGrowth ?? '']),
    },
    {
      name: '月度趋势',
      headers: ['月份', 'GMV', '核销', '实收', '净贡献'],
      rows: analytics.monthly.map((point) => [
        point.month,
        point.gmv,
        point.verifiedRevenue,
        point.netReceivable,
        point.netContribution,
      ]),
    },
    {
      name: '差异桥_Variance Bridge',
      headers: ['驱动因素', '金额变化', '占总变动%', '累计'],
      rows: [
        [bundle.bridge.baselineLabel, bundle.bridge.baselineRevenue, '', bundle.bridge.baselineRevenue],
        ...bundle.bridge.drivers.map((driver) => [
          driver.name,
          driver.amount,
          driver.shareOfVariance,
          driver.cumulative,
        ]),
        [bundle.bridge.currentLabel, bundle.bridge.currentRevenue, '', bundle.bridge.currentRevenue],
        ['核对', bundle.bridge.reconciled ? '通过' : '未通过', '', ''],
      ],
    },
    {
      name: '利润瀑布_Margin Waterfall',
      headers: ['步骤', '本期金额', '基准期金额'],
      rows: bundle.waterfall.current.map((step, index) => [
        step.name,
        step.amount,
        bundle.waterfall.baseline[index]?.amount ?? '',
      ]),
    },
    {
      name: '竞品对比矩阵_Competitor Matrix',
      headers: ['指标', ...bundle.matrix.columns],
      rows: bundle.matrix.rows.map((row, rowIndex) => [
        row,
        ...bundle.matrix.columns.map((_, colIndex) => {
          const cell = bundle.matrix.cells[rowIndex]?.[colIndex]
          return cell ? `${cell.display} · ${cell.badge}` : ''
        }),
      ]),
    },
    {
      name: '行动优先级_Action Matrix',
      headers: ['动作', '原因', '影响', '投入', '象限'],
      rows: bundle.diagnosis.actions.map((action) => [
        action.title,
        action.why,
        action.impact,
        action.effort,
        action.quadrant,
      ]),
    },
  ]
}

export function diagnosisWorkbookBuffer(analytics: AnalyticsResult, bundle: DiagnosisBundle): ArrayBuffer {
  return workbookBufferFromSheets(buildDiagnosisWorkbookSheets(analytics, bundle))
}

export function exportDiagnosisExcel(analytics: AnalyticsResult, bundle: DiagnosisBundle): void {
  downloadWorkbook('smb-diagnosis-report.xlsx', buildDiagnosisWorkbookSheets(analytics, bundle))
}
