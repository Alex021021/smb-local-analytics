import { useMemo, useState } from 'react'
import {
  CartesianGrid,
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
import type { CompetitorObservation, Platform, PromoTypeTag } from '../types'
import { chatWithFallback, DIAGNOSIS_CHAIN, extractJsonObject, VISION_CHAIN } from '../lib/openrouter'
import { competitorBriefAiPrompt, visionPrompt } from '../lib/consultant'
import {
  buildBattlecards,
  buildChangeLog,
  buildComparisonMatrix,
  buildOfferLadder,
  buildOurStorePublic,
  buildPositioningPoints,
  buildRuleBasedCompetitorBrief,
  buildSnapshotTimeline,
  enrichCompetitors,
  parseCompetitorBrief,
  parsePromoTypes,
  parseVisionField,
  parseVisionNumber,
  UNOBSERVED,
  type CompetitorBrief,
} from '../lib/competitors'
import { deltaClass, signedNumber } from '../lib/delta'
import { pct, yuan } from '../lib/money'
import { t, platformLabel } from '../i18n'
import { useStore } from '../store'
import { competitorObservationDeltas } from '../lib/competitors'
import { SignedDelta } from '../components/SignedDelta'

const LINE_COLORS = ['#c45c26', '#2f6f4e', '#2b5f8a', '#8a5a2b']

const emptyForm = {
  dealName: '',
  originalPrice: '',
  groupBuyPrice: '',
  discountPct: '',
  soldCount: '',
  rating: '',
  reviewCount: '',
  promos: '',
  packageContents: '',
  observationDate: '',
}

function badgeClass(badge: string): string {
  if (badge === '领先') return 'bg-[#e5f2ea] text-good'
  if (badge === '落后') return 'bg-[#fdecea] text-bad'
  if (badge === '本店') return 'bg-[#efe7d8] text-ink'
  return 'bg-[#eeeae3] text-muted'
}

function readStoredOurStore(): { rating: number; reviewCount: number } | null {
  try {
    const raw = localStorage.getItem('smb.ourStore.v1')
    return raw ? (JSON.parse(raw) as { rating: number; reviewCount: number }) : null
  } catch {
    return null
  }
}

export function CompetitorsPage() {
  const { settings, competitors, observations, setCompetitors, setObservations, analytics } = useStore()
  const lang = settings.lang
  const [name, setName] = useState('')
  const [platform, setPlatform] = useState<Platform>('meituan')
  const [distanceM, setDistanceM] = useState('200')
  const [category, setCategory] = useState('咖啡')
  const [notes, setNotes] = useState('')
  const [competitorId, setCompetitorId] = useState(competitors[0]?.id ?? '')
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const [briefBusy, setBriefBusy] = useState(false)
  const [message, setMessage] = useState('')
  const stored = readStoredOurStore()
  const [ourRating, setOurRating] = useState(String(stored?.rating ?? (settings.demoMode ? 4.8 : '')))
  const [ourReviews, setOurReviews] = useState(String(stored?.reviewCount ?? (settings.demoMode ? 386 : '')))
  const [brief, setBrief] = useState<CompetitorBrief>(() =>
    buildRuleBasedCompetitorBrief(
      buildOurStorePublic(analytics, stored, settings.demoMode),
      enrichCompetitors(competitors, observations, buildOurStorePublic(analytics, stored, settings.demoMode), analytics.kpis.aov),
    ),
  )

  const ourStore = useMemo(
    () =>
      buildOurStorePublic(
        analytics,
        {
          rating: ourRating ? Number(ourRating) : null,
          reviewCount: ourReviews ? Number(ourReviews) : null,
        },
        settings.demoMode,
      ),
    [analytics, ourRating, ourReviews, settings.demoMode],
  )
  const deals = useMemo(
    () => enrichCompetitors(competitors, observations, ourStore, analytics.kpis.aov),
    [competitors, observations, ourStore, analytics.kpis.aov],
  )
  const points = useMemo(() => buildPositioningPoints(ourStore, deals), [ourStore, deals])
  const matrix = useMemo(() => buildComparisonMatrix(ourStore, deals, analytics.kpis.aov), [ourStore, deals, analytics.kpis.aov])
  const ladder = useMemo(() => buildOfferLadder(ourStore, deals, analytics.skus), [ourStore, deals, analytics.skus])
  const timeline = useMemo(() => buildSnapshotTimeline(competitors, observations), [competitors, observations])
  const changeLog = useMemo(() => buildChangeLog(competitors, observations), [competitors, observations])
  const battlecards = useMemo(() => buildBattlecards(ourStore, deals), [ourStore, deals])
  const observationDeltas = competitorObservationDeltas(observations, analytics.kpis.aov)
  const deltaById = new Map(observationDeltas.map((item) => [item.id, item]))

  function persistOurStore(rating: string, reviews: string) {
    localStorage.setItem(
      'smb.ourStore.v1',
      JSON.stringify({ rating: Number(rating) || null, reviewCount: Number(reviews) || null }),
    )
  }

  async function onScreenshot(file: File) {
    if (!settings.apiKey) {
      setMessage(lang === 'zh' ? '请先在设置中填写 OpenRouter API Key。' : 'Add an OpenRouter API key in Settings first.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const dataUrl = await readFile(file)
      const result = await chatWithFallback({
        apiKey: settings.apiKey,
        chain: VISION_CHAIN,
        allowPaidModels: settings.allowPaidModels,
        jsonMode: true,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: visionPrompt() },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      })
      const parsed = extractJsonObject(result.content) as Record<string, unknown>
      setForm({
        dealName: parseVisionField(parsed.dealName).text,
        originalPrice: parseVisionField(parsed.originalPrice).text,
        groupBuyPrice: parseVisionField(parsed.groupBuyPrice).text,
        discountPct: parseVisionField(parsed.discountPct).text,
        soldCount: parseVisionField(parsed.soldCount).text,
        rating: parseVisionField(parsed.rating).text,
        reviewCount: parseVisionField(parsed.reviewCount).text,
        promos: parseVisionField(parsed.promos).text,
        packageContents: parseVisionField(parsed.packageContents).text,
        observationDate: parseVisionField(parsed.observationDate).text,
      })
      setMessage(lang === 'zh' ? `已用 ${result.model} 提取，请确认后保存。` : `Extracted with ${result.model}. Confirm before saving.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  function saveObservation(source: CompetitorObservation['source']) {
    if (!competitorId || !form.dealName || form.dealName === UNOBSERVED) return
    const original = parseVisionNumber(form.originalPrice)
    const groupBuy = parseVisionNumber(form.groupBuyPrice)
    const sold = parseVisionNumber(form.soldCount)
    const rating = parseVisionNumber(form.rating)
    const reviews = parseVisionNumber(form.reviewCount)
    const discountField = parseVisionNumber(form.discountPct)
    const unobservedFields = [
      original.missing ? 'originalPrice' : '',
      groupBuy.missing ? 'groupBuyPrice' : '',
      sold.missing ? 'soldCount' : '',
      rating.missing ? 'rating' : '',
      reviews.missing ? 'reviewCount' : '',
    ].filter(Boolean)
    const discount =
      (!discountField.missing && discountField.value) ||
      (original.value ? Number((((original.value - groupBuy.value) / original.value) * 100).toFixed(1)) : 0)
    const date =
      form.observationDate && form.observationDate !== UNOBSERVED
        ? form.observationDate
        : new Date().toISOString().slice(0, 10)
    const promoTypes = parsePromoTypes(form.promos === UNOBSERVED ? '' : form.promos) as PromoTypeTag[]
    setObservations([
      {
        id: `obs-${Date.now()}`,
        competitorId,
        date,
        dealName: form.dealName,
        originalPrice: original.value,
        groupBuyPrice: groupBuy.value,
        discountPct: discount,
        soldCount: sold.value,
        rating: rating.value,
        reviewCount: reviews.value,
        promos: form.promos === UNOBSERVED ? '' : form.promos,
        packageContents: form.packageContents === UNOBSERVED ? '' : form.packageContents,
        promoTypes,
        unobservedFields,
        source,
      },
      ...observations,
    ])
    setForm(emptyForm)
  }

  function generateRuleBrief() {
    setBrief(buildRuleBasedCompetitorBrief(ourStore, deals))
    setMessage(lang === 'zh' ? '已生成本地规则竞品简报。' : 'Rule-based competitor brief generated.')
  }

  async function generateAiBrief() {
    if (!settings.apiKey) {
      generateRuleBrief()
      setMessage(lang === 'zh' ? '未填写 API Key，已回退到本地规则简报。' : 'No API key, used the local rule brief.')
      return
    }
    setBriefBusy(true)
    try {
      const result = await chatWithFallback({
        apiKey: settings.apiKey,
        chain: DIAGNOSIS_CHAIN,
        allowPaidModels: settings.allowPaidModels,
        jsonMode: true,
        messages: [
          { role: 'system', content: 'Return JSON only. Never invent metrics. Never scrape.' },
          {
            role: 'user',
            content: competitorBriefAiPrompt(
              {
                ourStore,
                deals: deals.map((deal) => ({
                  name: deal.name,
                  priceIndex: deal.priceIndex,
                  discountDepth: deal.discountDepth,
                  priceBand: deal.priceBand,
                  salesMomentum: deal.salesMomentum,
                  ratingGap: deal.ratingGap,
                  promoTypes: deal.promoTypes,
                  latest: deal.observation,
                })),
                battlecards,
              },
              lang,
            ),
          },
        ],
      })
      const parsed = parseCompetitorBrief(extractJsonObject(result.content))
      if (!parsed) throw new Error(lang === 'zh' ? '模型未返回有效简报 JSON' : 'Model did not return brief JSON')
      setBrief(parsed)
      setMessage(`AI · ${result.model}`)
    } catch (error) {
      generateRuleBrief()
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBriefBusy(false)
    }
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">{t(lang, 'competitors')}</h1>
      <p className="text-sm text-muted">只记录你亲眼看到的公开页面信息，应用不会抓取平台数据。</p>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-2 md:grid-cols-6">
        <input className="rounded-lg border border-line px-2 py-1.5" placeholder="竞品名称" value={name} onChange={(e) => setName(e.target.value)} />
        <select className="rounded-lg border border-line px-2 py-1.5" value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
          <option value="meituan">美团</option>
          <option value="dianping">大众点评</option>
          <option value="douyin">抖音来客</option>
          <option value="xiaohongshu">小红书</option>
        </select>
        <input className="rounded-lg border border-line px-2 py-1.5" value={distanceM} onChange={(e) => setDistanceM(e.target.value)} />
        <input className="rounded-lg border border-line px-2 py-1.5" value={category} onChange={(e) => setCategory(e.target.value)} />
        <input className="rounded-lg border border-line px-2 py-1.5" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button
          className="rounded-lg bg-ink text-white px-3 py-1.5"
          onClick={() => {
            if (!name.trim()) return
            const id = `c-${Date.now()}`
            setCompetitors([...competitors, { id, name: name.trim(), platform, distanceM: Number(distanceM) || 0, category, notes }])
            setCompetitorId(id)
            setName('')
          }}
        >
          {t(lang, 'addCompetitor')}
        </button>
      </section>

      <div className="grid gap-3 md:grid-cols-3">
        {competitors.map((item) => (
          <div key={item.id} className="rounded-2xl border border-line bg-card p-4">
            <div className="font-medium">{item.name}</div>
            <div className="text-sm text-muted mt-1">
              {platformLabel(item.platform, lang)} · {item.distanceM}m · {item.category}
            </div>
            <p className="text-sm mt-2">{item.notes}</p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3">
        <h2 className="font-medium">{t(lang, 'addObservation')}</h2>
        <div className="grid gap-2 md:grid-cols-4">
          <select className="rounded-lg border border-line px-2 py-1.5" value={competitorId} onChange={(e) => setCompetitorId(e.target.value)}>
            {competitors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="套餐" value={form.dealName} onChange={(e) => setForm({ ...form, dealName: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="原价" value={form.originalPrice} onChange={(e) => setForm({ ...form, originalPrice: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="团购价" value={form.groupBuyPrice} onChange={(e) => setForm({ ...form, groupBuyPrice: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="已售" value={form.soldCount} onChange={(e) => setForm({ ...form, soldCount: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="评分" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="评价数" value={form.reviewCount} onChange={(e) => setForm({ ...form, reviewCount: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="促销" value={form.promos} onChange={(e) => setForm({ ...form, promos: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="套餐内容" value={form.packageContents} onChange={(e) => setForm({ ...form, packageContents: e.target.value })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="观察日期 YYYY-MM-DD" value={form.observationDate} onChange={(e) => setForm({ ...form, observationDate: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="rounded-lg bg-accent text-white px-3 py-1.5" onClick={() => saveObservation('manual')}>
            保存观察
          </button>
          <label className="rounded-lg border border-line px-3 py-1.5 cursor-pointer">
            {busy ? '识别中…' : t(lang, 'screenshot')}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void onScreenshot(file)
              }}
            />
          </label>
        </div>
        {message ? <p className="text-sm">{message}</p> : null}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3 md:grid-cols-4">
        <div>
          <div className="text-xs text-muted">本店评分</div>
          <input
            className="mt-1 w-full rounded-lg border border-line px-2 py-1.5"
            value={ourRating}
            onChange={(e) => {
              setOurRating(e.target.value)
              persistOurStore(e.target.value, ourReviews)
            }}
          />
        </div>
        <div>
          <div className="text-xs text-muted">本店评价数</div>
          <input
            className="mt-1 w-full rounded-lg border border-line px-2 py-1.5"
            value={ourReviews}
            onChange={(e) => {
              setOurReviews(e.target.value)
              persistOurStore(ourRating, e.target.value)
            }}
          />
        </div>
        <div>
          <div className="text-xs text-muted">本店对照价 / 客单价</div>
          <div className="mt-2 font-medium">{yuan(ourStore.groupBuyPrice)} / {yuan(analytics.kpis.aov)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">本店已售</div>
          <div className="mt-2 font-medium">{ourStore.soldCount}</div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">价格×评分定位图</h2>
        <div className="h-80">
          <ResponsiveContainer>
            <ScatterChart margin={{ top: 24, right: 28, bottom: 8, left: 8 }}>
              <CartesianGrid stroke="#eadfce" />
              <XAxis type="number" dataKey="price" name="团购价" unit="¥" />
              <YAxis type="number" dataKey="rating" name="评分" domain={[4, 5.05]} />
              <ZAxis type="number" dataKey="soldCount" range={[80, 400]} />
              <Tooltip cursor={{ strokeDasharray: '3 3' }} />
              <Legend />
              <Scatter name="本店" data={points.filter((item) => item.isOwn)} fill="#c45c26">
                <LabelList dataKey="name" position="top" />
              </Scatter>
              <Scatter name="竞品" data={points.filter((item) => !item.isOwn)} fill="#2b5f8a">
                <LabelList dataKey="name" position="top" />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4 text-sm">
          {(['低价高评', '高价高评', '低价低评', '高价低评'] as const).map((quadrant) => (
            <div key={quadrant} className="rounded-xl border border-line p-3">
              <div className="font-medium">{quadrant}</div>
              <div className="text-muted mt-1">
                {points.filter((item) => item.quadrant === quadrant).map((item) => item.name).join('、') || '—'}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">竞品对比矩阵</h2>
        <p className="px-4 pt-2 text-xs text-muted">徽章表示本店相对该竞品：领先 / 持平 / 落后。价格越低、评分/已售/折扣深度越高视为更有竞争力。</p>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">指标</th>
              {matrix.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row, rowIndex) => (
              <tr key={row} className="border-t border-line">
                <td className="p-3">{row}</td>
                {matrix.columns.map((column, colIndex) => {
                  const cell = matrix.cells[rowIndex]?.[colIndex]
                  return (
                    <td key={`${row}-${column}`} className="py-2 pr-3">
                      <div>{cell?.display}</div>
                      <span className={`inline-block mt-1 rounded-full px-2 py-0.5 text-xs ${badgeClass(cell?.badge ?? '持平')}`}>
                        {cell?.badge}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">套餐与折扣阶梯表</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">主体</th>
              <th>套餐</th>
              <th>内容</th>
              <th>原价</th>
              <th>团购价</th>
              <th>折扣深度</th>
              <th>促销类型</th>
              <th>匹配 SKU</th>
            </tr>
          </thead>
          <tbody>
            {ladder.map((row) => (
              <tr key={`${row.owner}-${row.dealName}`} className="border-t border-line">
                <td className="p-3">{row.owner}</td>
                <td>{row.dealName}</td>
                <td>{row.packageContents}</td>
                <td>{row.originalPrice == null ? UNOBSERVED : yuan(row.originalPrice)}</td>
                <td>{row.groupBuyPrice == null ? UNOBSERVED : yuan(row.groupBuyPrice)}</td>
                <td>{row.discountDepth == null ? UNOBSERVED : pct(row.discountDepth)}</td>
                <td>{row.promoTypes.join('、') || UNOBSERVED}</td>
                <td>{row.matchedSku}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">团购价变化趋势</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={timeline.price}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Legend />
                {competitors.map((item, index) => (
                  <Line key={item.id} type="monotone" dataKey={item.name} stroke={LINE_COLORS[index % LINE_COLORS.length]} strokeWidth={2} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-medium mb-3">公开已售变化趋势</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={timeline.sold}>
                <CartesianGrid stroke="#eadfce" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Legend />
                {competitors.map((item, index) => (
                  <Line key={item.id} type="monotone" dataKey={item.name} stroke={LINE_COLORS[index % LINE_COLORS.length]} strokeWidth={2} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">变更日志</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">日期</th>
              <th>竞品</th>
              <th>字段</th>
              <th>从</th>
              <th>到</th>
              <th>变化</th>
            </tr>
          </thead>
          <tbody>
            {changeLog.map((item, index) => (
              <tr key={`${item.date}-${item.competitor}-${item.field}-${index}`} className="border-t border-line">
                <td className="p-3">{item.date}</td>
                <td>{item.competitor}</td>
                <td>{item.field}</td>
                <td>{item.from}</td>
                <td>{item.to}</td>
                <td className={deltaClass(item.delta)}>{item.delta == null ? '—' : signedNumber(item.delta, item.field === '评分' ? 1 : 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {battlecards.map((card) => (
          <article key={card.competitorId} className="rounded-2xl border border-line bg-card p-4">
            <h2 className="font-medium">{card.name} · 竞品作战卡</h2>
            {(
              [
                ['对方强项', card.strengths],
                ['对方弱项', card.weaknesses],
                ['我们的优势', card.ourAdvantages],
                ['应对动作', card.counterMoves],
              ] as const
            ).map(([title, items]) => (
              <div key={title} className="mt-3">
                <div className="text-xs text-muted">{title}</div>
                <ul className="mt-1 grid gap-2 text-sm">
                  {items.map((item) => (
                    <li key={item.text}>
                      <span className="mr-2 rounded-full bg-[#efe7d8] px-2 py-0.5 text-xs">{item.layer}</span>
                      {item.text}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-card p-4 grid gap-3">
        <div className="flex flex-wrap gap-2">
          <h2 className="font-medium mr-auto">竞品简报</h2>
          <button className="rounded-lg border border-line px-3 py-1.5" onClick={generateRuleBrief}>
            生成本地规则简报
          </button>
          <button className="rounded-lg bg-accent text-white px-3 py-1.5" onClick={() => void generateAiBrief()} disabled={briefBusy}>
            {briefBusy ? '生成中…' : '生成 AI 竞品简报'}
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">最大机会</div>
            <p className="mt-1 text-sm">{brief.biggestOpportunity}</p>
          </div>
          <div className="rounded-xl border border-line p-3">
            <div className="text-xs text-muted">最大威胁</div>
            <p className="mt-1 text-sm">{brief.biggestThreat}</p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <div className="text-xs text-muted">Quick wins</div>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {brief.quickWins.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-xs text-muted">Strategic moves</div>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {brief.strategicMoves.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">观察日志</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">日期</th>
              <th>竞品</th>
              <th>套餐</th>
              <th>团购价</th>
              <th>价格变化</th>
              <th>折扣</th>
              <th>折扣变化</th>
              <th>已售</th>
              <th>销量变化</th>
              <th>评分</th>
              <th>评分变化</th>
              <th>评价变化</th>
              <th>促销</th>
              <th>对照自有客单价</th>
            </tr>
          </thead>
          <tbody>
            {observations.map((item) => {
              const delta = deltaById.get(item.id)
              return (
                <tr key={item.id} className="border-t border-line">
                  <td className="p-3">{item.date}</td>
                  <td>{competitors.find((c) => c.id === item.competitorId)?.name}</td>
                  <td>{item.dealName}</td>
                  <td>{item.unobservedFields?.includes('groupBuyPrice') ? UNOBSERVED : yuan(item.groupBuyPrice)}</td>
                  <td>
                    <SignedDelta value={delta?.priceDelta ?? null} digits={2} prefix="¥" />
                  </td>
                  <td>{item.discountPct.toFixed(1)}%</td>
                  <td>
                    <SignedDelta value={delta?.discountDelta ?? null} digits={1} suffix="pp" />
                  </td>
                  <td>{item.unobservedFields?.includes('soldCount') ? UNOBSERVED : item.soldCount}</td>
                  <td>
                    <SignedDelta value={delta?.soldDelta ?? null} digits={0} />
                  </td>
                  <td>{item.unobservedFields?.includes('rating') ? UNOBSERVED : item.rating}</td>
                  <td>
                    <SignedDelta value={delta?.ratingDelta ?? null} digits={1} />
                  </td>
                  <td>
                    <SignedDelta value={delta?.reviewDelta ?? null} digits={0} />
                  </td>
                  <td>{item.promos || UNOBSERVED}</td>
                  <td>
                    <SignedDelta value={delta?.vsAov ?? null} digits={2} prefix="¥" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <h2 className="font-medium p-4 pb-0">确定性竞品指标</h2>
        <table className="w-full text-sm mt-3">
          <thead className="text-left text-muted">
            <tr>
              <th className="p-3">竞品</th>
              <th>折扣深度</th>
              <th>价格指数</th>
              <th>价格带</th>
              <th>销量动能</th>
              <th>评分差</th>
              <th>评价增长</th>
            </tr>
          </thead>
          <tbody>
            {deals.map((deal) => (
              <tr key={deal.competitorId} className="border-t border-line">
                <td className="p-3">{deal.name}</td>
                <td>{deal.discountDepth == null ? UNOBSERVED : pct(deal.discountDepth)}</td>
                <td>{deal.priceIndex == null ? UNOBSERVED : deal.priceIndex.toFixed(2)}</td>
                <td>{deal.priceBand ?? UNOBSERVED}</td>
                <td className={deltaClass(deal.salesMomentum)}>{deal.salesMomentum == null ? '—' : signedNumber(deal.salesMomentum, 0)}</td>
                <td className={deltaClass(deal.ratingGap)}>{deal.ratingGap == null ? '—' : signedNumber(deal.ratingGap, 2)}</td>
                <td className={deltaClass(deal.reviewGrowth)}>{deal.reviewGrowth == null ? '—' : signedNumber(deal.reviewGrowth, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
