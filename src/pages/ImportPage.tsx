import { useMemo, useState } from 'react'
import { Upload } from 'lucide-react'
import type { ImportDraft, Platform } from '../types'
import { CANONICAL_FIELDS, FIELD_LABELS, resolvePresetMapping } from '../lib/presets'
import { detectPlatform } from '../lib/detect'
import { parseFile } from '../lib/excel'
import { lookupMapping, saveMapping } from '../lib/mappingCache'
import { detectCentsHint, dedupeRecords, mergeAdSpend, normalizeDraft, rebuildQuality } from '../lib/clean'
import { downloadWorkbook } from '../lib/excel'
import { platformLabel, t } from '../i18n'
import { useStore } from '../store'
import { ApiSyncPanel } from './ApiSyncPanel'
import { todayIso } from '../lib/period'

export function ImportPage() {
  const { settings, records, adSpend, aliases, replaceImported, setAdSpend } = useStore()
  const lang = settings.lang
  const [mode, setMode] = useState<'manual' | 'api'>('manual')
  const [drafts, setDrafts] = useState<ImportDraft[]>([])
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [adPlatform, setAdPlatform] = useState<Platform>('meituan')
  const [adMonth, setAdMonth] = useState(todayIso().slice(0, 7))
  const [adAmount, setAdAmount] = useState('1200')
  const [adChannel, setAdChannel] = useState('美团推广通')

  const current = drafts[active]

  async function handleFiles(files: FileList | File[]) {
    setBusy(true)
    setMessage('')
    try {
      const next: ImportDraft[] = []
      for (const file of Array.from(files)) {
        const sheets = await parseFile(file)
        for (const sheet of sheets) {
          if (sheet.skippedInstructionSheet) {
            next.push({
              fileName: file.name,
              sheetName: sheet.sheetName,
              headers: [],
              rows: [],
              platform: 'unknown',
              mapping: {},
              centsToYuan: false,
              centsHint: false,
              fromCache: false,
              skippedBlankRows: sheet.skippedBlankRows,
              skippedInstructionSheet: true,
            })
            continue
          }
          const detected = detectPlatform(sheet.headers, sheet.sheetName)
          const cached = lookupMapping(detected.platform, sheet.headers)
          const mapping = cached?.mapping ?? resolvePresetMapping(detected.platform, sheet.headers)
          const centsHint = detected.platform === 'xiaohongshu' && detectCentsHint(sheet.rows, mapping)
          next.push({
            fileName: file.name,
            sheetName: sheet.sheetName,
            headers: sheet.headers,
            rows: sheet.rows,
            platform: detected.platform,
            mapping,
            centsToYuan: cached?.centsToYuan ?? centsHint,
            centsHint,
            fromCache: Boolean(cached),
            skippedBlankRows: sheet.skippedBlankRows,
            skippedInstructionSheet: false,
          })
        }
      }
      setDrafts(next)
      const firstUsable = next.findIndex((draft) => !draft.skippedInstructionSheet)
      setActive(firstUsable >= 0 ? firstUsable : 0)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  function updateDraft(patch: Partial<ImportDraft>) {
    setDrafts((prev) => prev.map((draft, index) => (index === active ? { ...draft, ...patch } : draft)))
  }

  function confirmImport() {
    const usable = drafts.filter((draft) => !draft.skippedInstructionSheet && draft.rows.length)
    const normalized = usable.map((draft) => {
      saveMapping(draft.platform, draft.headers, draft.mapping, draft.centsToYuan)
      return normalizeDraft(draft)
    })
    const incomingRecords = normalized.flatMap((item) => item.records)
    const incomingAds = normalized.flatMap((item) => item.adSpend)
    const deduped = dedupeRecords([...records.filter((record) => record.sourceFile !== 'demo'), ...incomingRecords])
    const nextAds = mergeAdSpend(adSpend.filter((entry) => entry.note !== 'demo' && !entry.id.startsWith('ad-')), incomingAds)
    const quality = rebuildQuality(deduped.records, nextAds, aliases, {
      filesImported: usable.length,
      rowsRead: incomingRecords.length,
      blankRowsSkipped: drafts.reduce((sum, draft) => sum + draft.skippedBlankRows, 0),
      instructionSheetsSkipped: drafts.filter((draft) => draft.skippedInstructionSheet).length,
      duplicatesRemoved: deduped.duplicatesRemoved,
      refundUpdatesApplied: deduped.refundUpdatesApplied,
    })
    replaceImported({ records: deduped.records, adSpend: nextAds, quality })
    setMessage(lang === 'zh' ? `已导入 ${deduped.records.length} 条清洗后记录` : `Imported ${deduped.records.length} cleaned rows`)
  }

  const sampleLinks = useMemo(
    () => [
      ['douyin-sales.xlsx', '抖音来客售卖明细'],
      ['meituan-settlement.xlsx', '美团开店宝收益明细'],
      ['redemption.xlsx', '核销明细'],
      ['xiaohongshu.xlsx', '小红书订单'],
      ['adspend.csv', '推广花费'],
    ],
    [],
  )

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold">{t(lang, 'import')}</h1>
        <p className="text-sm text-muted mt-1">{t(lang, 'dropHint')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          className={`rounded-xl px-4 py-2 text-sm border ${mode === 'manual' ? 'bg-ink text-white border-ink' : 'bg-card border-line'}`}
          onClick={() => setMode('manual')}
        >
          {t(lang, 'manualUpload')}
        </button>
        <button
          className={`rounded-xl px-4 py-2 text-sm border ${mode === 'api' ? 'bg-ink text-white border-ink' : 'bg-card border-line'}`}
          onClick={() => setMode('api')}
        >
          {t(lang, 'autoConnect')}
        </button>
      </div>

      {mode === 'api' ? <ApiSyncPanel /> : null}

      {mode === 'manual' ? (
      <>
      <label
        className="rounded-2xl border-2 border-dashed border-[#d7c7b0] bg-card p-8 text-center cursor-pointer"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void handleFiles(event.dataTransfer.files)
        }}
      >
        <Upload className="mx-auto mb-3 text-accent" />
        <div>{busy ? '解析中…' : '点击或拖拽上传多个文件'}</div>
        <input
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files)
          }}
        />
      </label>

      <div className="flex flex-wrap gap-2 text-sm">
        {sampleLinks.map(([file, label]) => (
          <a key={file} className="rounded-lg border border-line bg-card px-3 py-1.5" href={`${import.meta.env.BASE_URL}samples/${file}`}>
            下载样例 · {label}
          </a>
        ))}
        <button
          className="rounded-lg border border-line bg-card px-3 py-1.5"
          onClick={() =>
            downloadWorkbook('smb-blank-template.xlsx', [
              {
                name: 'mapping',
                headers: ['订单号', '商品名称', '售卖金额', '核销时间', '状态'],
                rows: [['ORDER-001', '燕麦拿铁', 28, '2026-12-01 12:00:00', '已核销']],
              },
            ])
          }
        >
          下载空白映射模板
        </button>
      </div>

      {drafts.length ? (
        <section className="rounded-2xl border border-line bg-card p-4 grid gap-4">
          <div className="flex flex-wrap gap-2">
            {drafts.map((draft, index) => (
              <button
                key={`${draft.fileName}-${draft.sheetName}`}
                className={`rounded-lg px-3 py-1.5 text-sm border ${index === active ? 'bg-ink text-white' : 'border-line'}`}
                onClick={() => setActive(index)}
              >
                {draft.fileName} / {draft.sheetName}
              </button>
            ))}
          </div>
          {current?.skippedInstructionSheet ? (
            <p>已自动跳过说明页「{current.sheetName}」。</p>
          ) : current ? (
            <>
              <div className="grid gap-3 md:grid-cols-3 text-sm">
                <label>
                  平台
                  <select
                    className="mt-1 w-full rounded-lg border border-line px-2 py-1.5"
                    value={current.platform}
                    onChange={(event) => {
                      const platform = event.target.value as Platform
                      updateDraft({ platform, mapping: resolvePresetMapping(platform, current.headers) })
                    }}
                  >
                    {(['douyin', 'meituan', 'dianping', 'xiaohongshu', 'redemption', 'adspend', 'unknown'] as const).map((item) => (
                      <option key={item} value={item}>
                        {platformLabel(item, lang)}
                      </option>
                    ))}
                  </select>
                </label>
                <div>识别表头 {current.headers.length} 列 · 数据 {current.rows.length} 行</div>
                <label className="flex items-center gap-2 mt-6">
                  <input
                    type="checkbox"
                    checked={current.centsToYuan}
                    onChange={(event) => updateDraft({ centsToYuan: event.target.checked })}
                  />
                  {t(lang, 'cents')}
                  {current.centsHint ? <span className="text-accent">（检测到可能为分）</span> : null}
                </label>
              </div>
              {current.fromCache ? <p className="text-sm text-good">已命中本地表头哈希缓存，可直接复用映射。</p> : null}
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted">
                      <th className="py-2">标准字段</th>
                      <th>源列</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CANONICAL_FIELDS.map((field) => (
                      <tr key={field} className="border-t border-line">
                        <td className="py-2">{FIELD_LABELS[field][lang]}</td>
                        <td>
                          <select
                            className="w-full rounded-lg border border-line px-2 py-1"
                            value={current.mapping[field] ?? ''}
                            onChange={(event) =>
                              updateDraft({ mapping: { ...current.mapping, [field]: event.target.value || undefined } })
                            }
                          >
                            <option value="">（不映射）</option>
                            {current.headers.map((header) => (
                              <option key={header} value={header}>
                                {header}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="rounded-xl bg-accent px-4 py-2 text-white w-fit" onClick={confirmImport}>
                {t(lang, 'confirmImport')}
              </button>
            </>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3 md:grid-cols-5">
        <h2 className="md:col-span-5 font-medium">快速录入月度推广花费</h2>
        <select className="rounded-lg border border-line px-2 py-1.5" value={adPlatform} onChange={(e) => setAdPlatform(e.target.value as Platform)}>
          <option value="meituan">美团推广通</option>
          <option value="douyin">巨量本地推</option>
          <option value="xiaohongshu">小红书聚光</option>
        </select>
        <input className="rounded-lg border border-line px-2 py-1.5" value={adChannel} onChange={(e) => setAdChannel(e.target.value)} />
        <input className="rounded-lg border border-line px-2 py-1.5" value={adMonth} onChange={(e) => setAdMonth(e.target.value)} />
        <input className="rounded-lg border border-line px-2 py-1.5" value={adAmount} onChange={(e) => setAdAmount(e.target.value)} />
        <button
          className="rounded-lg bg-ink text-white px-3 py-1.5"
          onClick={() =>
            setAdSpend(
              mergeAdSpend(adSpend, [
                {
                  id: `manual-${Date.now()}`,
                  platform: adPlatform,
                  channel: adChannel,
                  month: adMonth,
                  amount: Number(adAmount) || 0,
                  note: 'manual',
                },
              ]),
            )
          }
        >
          保存花费
        </button>
      </section>
      {message ? <p className="text-sm">{message}</p> : null}
      </>
      ) : null}
    </div>
  )
}
