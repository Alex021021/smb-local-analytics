import { useMemo, useState } from 'react'
import { compactSummary } from '../lib/analytics'
import { buildRuleBasedReport, diagnosisPrompt } from '../lib/consultant'
import { datasetHash } from '../lib/hash'
import {
  chatWithFallback,
  DIAGNOSIS_CHAIN,
  readCachedReport,
  readDailyUsage,
  writeCachedReport,
} from '../lib/openrouter'
import { buildMarkdownReport, downloadText, exportNormalizedExcel } from '../lib/export'
import { t } from '../i18n'
import { useStore } from '../store'

export function ReportPage() {
  const { settings, analytics, quality, competitors, observations, records } = useStore()
  const lang = settings.lang
  const hash = useMemo(
    () => datasetHash({ kpis: analytics.kpis, quality, competitors, observations }),
    [analytics.kpis, quality, competitors, observations],
  )
  const [markdown, setMarkdown] = useState(() =>
    buildRuleBasedReport(analytics, quality, competitors, observations, lang),
  )
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  function generateRules() {
    setMarkdown(buildRuleBasedReport(analytics, quality, competitors, observations, lang))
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
      setMarkdown(cached)
      setMessage(lang === 'zh' ? '已复用本地缓存报告。' : 'Loaded cached report.')
      return
    }
    setBusy(true)
    try {
      const summary = compactSummary(analytics, quality.warnings)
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
        messages: [
          { role: 'system', content: 'Return Markdown only. Never invent metrics.' },
          { role: 'user', content: diagnosisPrompt(summary, competitorContext, lang) },
        ],
      })
      setMarkdown(result.content)
      writeCachedReport(hash, result.content)
      setMessage(`AI · ${result.model}`)
    } catch (error) {
      generateRules()
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const full = buildMarkdownReport(analytics, quality, markdown)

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
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => exportNormalizedExcel(records)}>
          {t(lang, 'exportXlsx')}
        </button>
        <button className="rounded-lg border border-line bg-card px-3 py-1.5" onClick={() => window.print()}>
          {t(lang, 'print')}
        </button>
      </div>
      <p className="no-print text-sm text-muted">
        {t(lang, 'dailyUsage')}: {readDailyUsage()} / 50
      </p>
      {message ? <p className="no-print text-sm">{message}</p> : null}
      <article className="print-sheet rounded-2xl border border-line bg-card p-6 whitespace-pre-wrap leading-7">{full}</article>
    </div>
  )
}
