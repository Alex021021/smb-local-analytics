import { useState } from 'react'
import { t } from '../i18n'
import {
  CONNECTOR_DEFAULTS,
  CONNECTOR_IDS,
  clearConnectorCredentials,
  corsGuidance,
  testConnector,
  type AuthMode,
  type AutoSyncInterval,
  type ConnectionStatus,
  type ConnectorConfig,
  type ConnectorId,
} from '../lib/connectors'
import { useStore } from '../store'

function statusLabel(status: ConnectionStatus, lang: 'zh' | 'en'): string {
  const zh: Record<ConnectionStatus, string> = {
    disconnected: '未连接',
    connected: '已连接',
    demo: '模拟模式',
    error: '同步异常',
  }
  const en: Record<ConnectionStatus, string> = {
    disconnected: 'Disconnected',
    connected: 'Connected',
    demo: 'Demo mode',
    error: 'Sync error',
  }
  return (lang === 'zh' ? zh : en)[status]
}

function statusClass(status: ConnectionStatus): string {
  if (status === 'connected') return 'bg-[#e7f3ec] text-good'
  if (status === 'demo') return 'bg-[#e7eef5] text-info'
  if (status === 'error') return 'bg-[#fdecea] text-bad'
  return 'bg-[#f4efe6] text-muted'
}

export function ApiSyncPanel() {
  const { settings, connectors, setConnectors, syncHistory, runConnectorSync } = useStore()
  const lang = settings.lang
  const [busyId, setBusyId] = useState<string>('')
  const [feedback, setFeedback] = useState<Record<string, string>>({})

  function patch(id: ConnectorId, next: Partial<ConnectorConfig>) {
    setConnectors(connectors.map((item) => (item.id === id ? { ...item, ...next } : item)))
  }

  async function onTest(config: ConnectorConfig) {
    setBusyId(`test-${config.id}`)
    const result = await testConnector(config, lang)
    setFeedback((prev) => ({ ...prev, [config.id]: result.message }))
    patch(config.id, {
      status: result.ok ? (result.demo ? 'demo' : 'connected') : 'error',
      lastMessage: result.message,
    })
    setBusyId('')
  }

  async function onSync(id: ConnectorId, demo: boolean) {
    setBusyId(`${demo ? 'demo' : 'sync'}-${id}`)
    const entry = await runConnectorSync(id, demo)
    setFeedback((prev) => ({
      ...prev,
      [id]: entry.ok
        ? lang === 'zh'
          ? `同步完成：拉取 ${entry.recordsPulled} 条，去重跳过 ${entry.duplicatesSkipped} 条。`
          : `Synced ${entry.recordsPulled} rows, skipped ${entry.duplicatesSkipped} duplicates.`
        : `${entry.message}. ${corsGuidance(lang)}`,
    }))
    setBusyId('')
  }

  async function onDemoAll() {
    setBusyId('demo-all')
    for (const id of CONNECTOR_IDS) {
      await runConnectorSync(id, true)
    }
    setFeedback((prev) => ({
      ...prev,
      all: lang === 'zh' ? '已完成全部平台模拟同步，看板已刷新。' : 'Demo-synced every platform and refreshed the dashboard.',
    }))
    setBusyId('')
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-2xl border border-line bg-card p-4 grid gap-2">
        <p className="text-sm">{t(lang, 'privacyConnectors')}</p>
        <p className="text-sm text-muted">{corsGuidance(lang)}</p>
        <div className="flex flex-wrap gap-2">
          <a
            className="rounded-lg border border-line px-3 py-1.5 text-sm"
            href={`${import.meta.env.BASE_URL}docs/api-connector-guide.md`}
            target="_blank"
            rel="noreferrer"
          >
            {t(lang, 'connectorGuide')}
          </a>
          <button
            className="rounded-lg border border-line px-3 py-1.5 text-sm"
            onClick={() => {
              setConnectors(clearConnectorCredentials())
              setFeedback({})
            }}
          >
            {t(lang, 'clearCredentials')}
          </button>
          <button className="rounded-lg bg-accent text-white px-3 py-1.5 text-sm" onClick={() => void onDemoAll()} disabled={Boolean(busyId)}>
            {t(lang, 'demoSyncAll')}
          </button>
        </div>
        {feedback.all ? <p className="text-sm">{feedback.all}</p> : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {connectors.map((config) => (
          <section key={config.id} className="rounded-2xl border border-line bg-card p-4 grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-medium">{lang === 'zh' ? CONNECTOR_DEFAULTS[config.id].labelZh : CONNECTOR_DEFAULTS[config.id].labelEn}</h2>
                <p className="text-xs text-muted mt-1">{config.lastSyncAt ? `${lang === 'zh' ? '上次同步' : 'Last sync'} ${config.lastSyncAt}` : lang === 'zh' ? '尚未同步' : 'Not synced yet'}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(config.status)}`}>{statusLabel(config.status, lang)}</span>
            </div>
            <label className="grid gap-1 text-sm">
              Endpoint URL
              <input className="rounded-lg border border-line px-2 py-1.5" value={config.endpoint} onChange={(event) => patch(config.id, { endpoint: event.target.value })} />
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="grid gap-1 text-sm">
                {lang === 'zh' ? '鉴权方式' : 'Auth mode'}
                <select
                  className="rounded-lg border border-line px-2 py-1.5"
                  value={config.authMode}
                  onChange={(event) => patch(config.id, { authMode: event.target.value as AuthMode })}
                >
                  <option value="bearer">Bearer Token</option>
                  <option value="apiKey">API Key</option>
                  <option value="oauth">OAuth Access Token + App ID</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                App ID
                <input className="rounded-lg border border-line px-2 py-1.5" value={config.appId} onChange={(event) => patch(config.id, { appId: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                Token / API Key
                <input type="password" className="rounded-lg border border-line px-2 py-1.5" value={config.token} onChange={(event) => patch(config.id, { token: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                {lang === 'zh' ? '门店 / POI ID' : 'Store / POI ID'}
                <input className="rounded-lg border border-line px-2 py-1.5" value={config.storeId} onChange={(event) => patch(config.id, { storeId: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                {t(lang, 'startDate')}
                <input type="date" className="rounded-lg border border-line px-2 py-1.5" value={config.startDate} onChange={(event) => patch(config.id, { startDate: event.target.value })} />
              </label>
              <label className="grid gap-1 text-sm">
                {t(lang, 'endDate')}
                <input type="date" className="rounded-lg border border-line px-2 py-1.5" value={config.endDate} onChange={(event) => patch(config.id, { endDate: event.target.value })} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={config.autoSync} onChange={(event) => patch(config.id, { autoSync: event.target.checked })} />
                {t(lang, 'autoSync')}
              </label>
              <select
                className="rounded-lg border border-line px-2 py-1"
                value={config.autoSyncInterval}
                onChange={(event) => patch(config.id, { autoSyncInterval: event.target.value as AutoSyncInterval })}
              >
                <option value="15m">{lang === 'zh' ? '每 15 分钟' : 'Every 15 min'}</option>
                <option value="1h">{lang === 'zh' ? '每小时' : 'Hourly'}</option>
                <option value="daily">{lang === 'zh' ? '每天' : 'Daily'}</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="rounded-lg border border-line px-3 py-1.5 text-sm" onClick={() => void onTest(config)} disabled={Boolean(busyId)}>
                {t(lang, 'testConnection')}
              </button>
              <button className="rounded-lg bg-ink text-white px-3 py-1.5 text-sm" onClick={() => void onSync(config.id, false)} disabled={Boolean(busyId)}>
                {t(lang, 'syncNow')}
              </button>
              <button className="rounded-lg bg-accent text-white px-3 py-1.5 text-sm" onClick={() => void onSync(config.id, true)} disabled={Boolean(busyId)}>
                {t(lang, 'demoSync')}
              </button>
            </div>
            {feedback[config.id] ? <p className="text-sm">{feedback[config.id]}</p> : null}
          </section>
        ))}
      </div>

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-medium mb-3">{t(lang, 'syncHistory')}</h2>
        {syncHistory.length ? (
          <ul className="text-sm grid gap-2">
            {syncHistory.map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-2 border-t border-line pt-2">
                <span>{entry.at}</span>
                <span>{entry.connectorId === 'all' ? (lang === 'zh' ? '全部平台' : 'All platforms') : lang === 'zh' ? CONNECTOR_DEFAULTS[entry.connectorId].labelZh : CONNECTOR_DEFAULTS[entry.connectorId].labelEn}</span>
                <span>{entry.ok ? (lang === 'zh' ? '成功' : 'OK') : lang === 'zh' ? '失败' : 'Failed'}</span>
                <span>
                  {lang === 'zh' ? '拉取' : 'Pulled'} {entry.recordsPulled}
                </span>
                <span>
                  {lang === 'zh' ? '去重跳过' : 'Duplicates skipped'} {entry.duplicatesSkipped}
                </span>
                {entry.demo ? <span className="text-info">{lang === 'zh' ? '模拟' : 'Demo'}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{lang === 'zh' ? '还没有同步记录。' : 'No sync history yet.'}</p>
        )}
      </section>
    </div>
  )
}
