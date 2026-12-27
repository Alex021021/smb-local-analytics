import { useState } from 'react'
import type { CompetitorObservation, Platform } from '../types'
import { chatWithFallback, extractJsonObject, VISION_CHAIN } from '../lib/openrouter'
import { visionPrompt } from '../lib/consultant'
import { yuan } from '../lib/money'
import { t, platformLabel } from '../i18n'
import { useStore } from '../store'
import { competitorObservationDeltas } from '../lib/competitors'
import { SignedDelta } from '../components/SignedDelta'

const emptyObs = {
  dealName: '',
  originalPrice: 0,
  groupBuyPrice: 0,
  discountPct: 0,
  soldCount: 0,
  rating: 0,
  reviewCount: 0,
  promos: '',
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
  const [form, setForm] = useState(emptyObs)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const observationDeltas = competitorObservationDeltas(observations, analytics.kpis.aov)
  const deltaById = new Map(observationDeltas.map((item) => [item.id, item]))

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
      const parsed = extractJsonObject(result.content) as Partial<typeof emptyObs>
      setForm({
        dealName: String(parsed.dealName ?? ''),
        originalPrice: Number(parsed.originalPrice ?? 0),
        groupBuyPrice: Number(parsed.groupBuyPrice ?? 0),
        discountPct: Number(parsed.discountPct ?? 0),
        soldCount: Number(parsed.soldCount ?? 0),
        rating: Number(parsed.rating ?? 0),
        reviewCount: Number(parsed.reviewCount ?? 0),
        promos: String(parsed.promos ?? ''),
      })
      setMessage(lang === 'zh' ? `已用 ${result.model} 提取，请确认后保存。` : `Extracted with ${result.model}. Confirm before saving.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  function saveObservation(source: CompetitorObservation['source']) {
    if (!competitorId || !form.dealName) return
    const discount =
      form.discountPct ||
      (form.originalPrice ? Number((((form.originalPrice - form.groupBuyPrice) / form.originalPrice) * 100).toFixed(1)) : 0)
    setObservations([
      {
        id: `obs-${Date.now()}`,
        competitorId,
        date: new Date().toISOString().slice(0, 10),
        ...form,
        discountPct: discount,
        source,
      },
      ...observations,
    ])
    setForm(emptyObs)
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
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="原价" value={form.originalPrice} onChange={(e) => setForm({ ...form, originalPrice: Number(e.target.value) })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="团购价" value={form.groupBuyPrice} onChange={(e) => setForm({ ...form, groupBuyPrice: Number(e.target.value) })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="已售" value={form.soldCount} onChange={(e) => setForm({ ...form, soldCount: Number(e.target.value) })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="评分" value={form.rating} onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="评价数" value={form.reviewCount} onChange={(e) => setForm({ ...form, reviewCount: Number(e.target.value) })} />
          <input className="rounded-lg border border-line px-2 py-1.5" placeholder="促销" value={form.promos} onChange={(e) => setForm({ ...form, promos: e.target.value })} />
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

      <section className="rounded-2xl border border-line bg-card overflow-auto">
        <table className="w-full text-sm">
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
              <th>评分变化</th>
              <th>评价变化</th>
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
                  <td>{yuan(item.groupBuyPrice)}</td>
                  <td>
                    <SignedDelta value={delta?.priceDelta ?? null} digits={2} prefix="¥" />
                  </td>
                  <td>{item.discountPct.toFixed(1)}%</td>
                  <td>
                    <SignedDelta value={delta?.discountDelta ?? null} digits={1} suffix="pp" />
                  </td>
                  <td>{item.soldCount}</td>
                  <td>
                    <SignedDelta value={delta?.soldDelta ?? null} digits={0} />
                  </td>
                  <td>
                    <SignedDelta value={delta?.ratingDelta ?? null} digits={1} />
                  </td>
                  <td>
                    <SignedDelta value={delta?.reviewDelta ?? null} digits={0} />
                  </td>
                  <td>
                    <SignedDelta value={delta?.vsAov ?? null} digits={2} prefix="¥" />
                  </td>
                </tr>
              )
            })}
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
