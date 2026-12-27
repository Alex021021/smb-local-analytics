import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { computeAnalytics } from '../lib/analytics'
import { rebuildQuality } from '../lib/clean'
import { buildRuleBasedReport, buildStructuredRuleDiagnosis } from '../lib/consultant'
import { buildDemoDataset } from '../lib/demo'
import { diagnosisWorkbookBuffer } from '../lib/export'
import { containsRawMarkdownSyntax, markdownToDiagnosisSections, parseMarkdown, stripMarkdownSyntax } from '../lib/markdown'
import {
  buildDiagnosisWorkbookSheets,
  buildKpiCards,
  computeMomChange,
  monthlyTrend,
  platformChartRows,
  skuChartRows,
  structuredDiagnosisFromMarkdown,
} from '../lib/report'

describe('diagnosis report formatting and Excel export', () => {
  const demo = buildDemoDataset()
  const quality = rebuildQuality(demo.records, demo.adSpend, demo.aliases)
  const analytics = computeAnalytics(demo.records, demo.adSpend, demo.aliases)
  const diagnosis = buildStructuredRuleDiagnosis(analytics, quality, demo.competitors, demo.observations, 'zh')

  it('formats KPI cards, MoM badges, and chart rows from deterministic analytics', () => {
    const mom = computeMomChange(analytics.monthly, 'all')
    const cards = buildKpiCards(analytics, mom, 'zh')
    expect(cards.map((card) => card.key)).toEqual([
      'gmv',
      'verified',
      'contribution',
      'adSpend',
      'roas',
      'redemption',
      'refund',
      'aov',
    ])
    expect(cards[0]?.value.startsWith('¥')).toBe(true)
    expect(mom.gmv).not.toBeNull()
    expect(monthlyTrend(analytics.monthly)[0]?.roas).toBeGreaterThanOrEqual(0)
    expect(platformChartRows(analytics.platforms, 'zh').every((row) => row.name && row.feesAndAds >= 0)).toBe(true)
    const skuRows = skuChartRows(analytics.skus)
    expect(skuRows.length).toBeGreaterThan(0)
    expect(skuRows.some((row) => row.declining)).toBe(true)
    expect(skuRows.find((row) => row.declining)?.fill).toBe('#b42318')
    expect(skuRows.some((row) => (row.momGrowth ?? 0) > 0 && row.fill === '#2f6f4e')).toBe(true)
  })

  it('parses consultant Markdown into headings, lists, and tables without leaving raw syntax in text nodes', () => {
    const markdown = [
      '# 月度经营诊断',
      '',
      '本报告由本地指标生成。',
      '',
      '## 核心结论',
      '- 售卖 GMV **¥100.00**',
      '',
      '## 下月行动清单',
      '- 核销率偏低：提醒未核销用户。',
      '',
      '| 指标 | 数值 |',
      '| --- | --- |',
      '| GMV | ¥100.00 |',
    ].join('\n')
    const blocks = parseMarkdown(markdown)
    expect(blocks.some((block) => block.type === 'heading' && block.text === '核心结论')).toBe(true)
    expect(blocks.some((block) => block.type === 'table' && block.headers.includes('指标'))).toBe(true)
    expect(blocks.some((block) => block.type === 'list')).toBe(true)
    const visible = blocks
      .flatMap((block) => {
        if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'quote') return [block.text]
        if (block.type === 'list') return block.items
        if (block.type === 'table') return [...block.headers, ...block.rows.flat()]
        return []
      })
      .join('\n')
    expect(visible).not.toMatch(/^#/m)
    expect(visible).not.toContain('| --- |')
    expect(containsRawMarkdownSyntax(visible.replace(/\*\*/g, ''))).toBe(false)
    expect(stripMarkdownSyntax('## 核心结论 **GMV**')).toBe('核心结论 GMV')
    const sections = markdownToDiagnosisSections(markdown)
    expect(sections.some((section) => section.kind === 'actions')).toBe(true)
    const structured = structuredDiagnosisFromMarkdown(markdown, 'zh')
    expect(structured.actions[0]?.text).toContain('核销率偏低')
    expect(structured.findings.join(' ')).toContain('GMV')
  })

  it('exports an eight-sheet diagnosis workbook with KPI, platform, SKU, action, and consultant sheets', () => {
    const sheets = buildDiagnosisWorkbookSheets(analytics, quality, diagnosis, 'zh')
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      '经营总览_KPI',
      '平台对账对比',
      '商品SKU明细',
      '诊断与优化行动',
      '差异桥_Variance Bridge',
      '利润瀑布_Margin Waterfall',
      '竞品对比矩阵_Competitor Matrix',
      '行动优先级_Action Matrix',
    ])
    expect(sheets[0]?.rows.some((row) => row[0] === '售卖金额 GMV')).toBe(true)
    expect(sheets[1]?.rows.length).toBe(analytics.platforms.length)
    expect(sheets[2]?.rows.length).toBe(analytics.skus.length)
    expect(sheets[3]?.rows.some((row) => row[0] === '下月行动')).toBe(true)

    const buffer = diagnosisWorkbookBuffer(analytics, quality, diagnosis, 'zh')
    const workbook = XLSX.read(buffer, { type: 'array' })
    expect(workbook.SheetNames).toEqual([
      '经营总览_KPI',
      '平台对账对比',
      '商品SKU明细',
      '诊断与优化行动',
      '差异桥_Variance Bridge',
      '利润瀑布_Margin Waterfall',
      '竞品对比矩阵_Competitor Matrix',
      '行动优先级_Action Matrix',
    ])
    const kpiSheet = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets['经营总览_KPI']!, { header: 1 })
    expect(kpiSheet[0]).toEqual(['指标', '数值'])
    expect(kpiSheet.some((row) => row[0] === '净贡献')).toBe(true)
    const actionSheet = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets['诊断与优化行动']!, { header: 1 })
    expect(actionSheet.some((row) => String(row[2] ?? '').includes('规则引擎') || String(row[2] ?? '').includes('本地确定性'))).toBe(true)
  })

  it('keeps the Markdown export path free of UI rendering concerns', () => {
    const markdown = buildRuleBasedReport(analytics, quality, demo.competitors, demo.observations, 'zh')
    expect(markdown).toContain('## 核心结论')
    expect(markdown).toContain('## 下月行动清单')
  })
})
