import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type {
  AdSpendEntry,
  AnalyticsResult,
  AppSettings,
  Competitor,
  CompetitorObservation,
  DataQualityReport,
  NormalizedRecord,
  Platform,
  ProductAlias,
} from './types'
import { computeAnalytics } from './lib/analytics'
import { applyAliases } from './lib/aliases'
import { buildDemoDataset } from './lib/demo'
import { rebuildQuality } from './lib/clean'
import {
  defaultSettings,
  loadPersistedState,
  loadSettings,
  savePersistedState,
  saveSettings,
} from './lib/storage'
import {
  defaultPeriod,
  resolvePreset,
  type CompareMode,
  type DateRange,
  type PeriodPreset,
  type PeriodSelection,
} from './lib/period'
import {
  appendSyncHistory,
  applySyncedPayload,
  autoSyncMs,
  buildDemoApiPayload,
  fetchConnectorPayload,
  loadConnectors,
  loadSyncHistory,
  qualityAfterSync,
  saveConnectors,
  type ConnectorConfig,
  type ConnectorId,
  type SyncHistoryEntry,
} from './lib/connectors'

interface StoreValue {
  settings: AppSettings
  setSettings: (next: AppSettings) => void
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
  aliases: ProductAlias[]
  competitors: Competitor[]
  observations: CompetitorObservation[]
  quality: DataQualityReport
  month: string
  platform: Platform | 'all'
  period: PeriodSelection
  setMonth: (month: string) => void
  setPlatform: (platform: Platform | 'all') => void
  setPreset: (preset: PeriodPreset) => void
  setCustomRange: (current: DateRange) => void
  setCompareRange: (baseline: DateRange | null, compareMode?: CompareMode) => void
  analytics: AnalyticsResult
  connectors: ConnectorConfig[]
  setConnectors: (next: ConnectorConfig[]) => void
  syncHistory: SyncHistoryEntry[]
  runConnectorSync: (id: ConnectorId, demo?: boolean) => Promise<SyncHistoryEntry>
  loadDemo: () => void
  clearAll: () => void
  replaceImported: (payload: {
    records: NormalizedRecord[]
    adSpend: AdSpendEntry[]
    quality: DataQualityReport
  }) => void
  setAliases: (aliases: ProductAlias[]) => void
  setAdSpend: (entries: AdSpendEntry[]) => void
  setCompetitors: (items: Competitor[]) => void
  setObservations: (items: CompetitorObservation[]) => void
}

const StoreContext = createContext<StoreValue | null>(null)

const emptyQuality: DataQualityReport = {
  filesImported: 0,
  rowsRead: 0,
  blankRowsSkipped: 0,
  instructionSheetsSkipped: 0,
  duplicatesRemoved: 0,
  refundUpdatesApplied: 0,
  longIdsPreserved: 0,
  meituanChecked: 0,
  meituanAnomalies: [],
  missingAdSpendMonths: [],
  unmappedProducts: [],
  warnings: [],
}

const DEMO_VERSION = '3'

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<AppSettings>(defaultSettings)
  const [records, setRecords] = useState<NormalizedRecord[]>([])
  const [adSpend, setAdSpendState] = useState<AdSpendEntry[]>([])
  const [aliases, setAliasesState] = useState<ProductAlias[]>([])
  const [competitors, setCompetitorsState] = useState<Competitor[]>([])
  const [observations, setObservationsState] = useState<CompetitorObservation[]>([])
  const [quality, setQuality] = useState<DataQualityReport>(emptyQuality)
  const [month, setMonth] = useState('all')
  const [platform, setPlatform] = useState<Platform | 'all'>('all')
  const [period, setPeriod] = useState<PeriodSelection>(defaultPeriod)
  const [connectors, setConnectorsState] = useState<ConnectorConfig[]>([])
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEntry[]>([])
  const [ready, setReady] = useState(false)
  const recordsRef = useRef(records)
  const adsRef = useRef(adSpend)
  const aliasesRef = useRef(aliases)
  const connectorsRef = useRef(connectors)
  useEffect(() => {
    recordsRef.current = records
    adsRef.current = adSpend
    aliasesRef.current = aliases
    connectorsRef.current = connectors
  }, [records, adSpend, aliases, connectors])

  useEffect(() => {
    const loaded = loadSettings()
    setSettingsState(loaded)
    setConnectorsState(loadConnectors())
    setSyncHistory(loadSyncHistory())
    void loadPersistedState().then((persisted) => {
      const demoVersion = localStorage.getItem('smb.demoVersion')
      const staleDemo = loaded.demoMode && demoVersion !== DEMO_VERSION
      if (persisted && persisted.records.length && !staleDemo) {
        setRecords(persisted.records)
        setAdSpendState(persisted.adSpend)
        setAliasesState(persisted.aliases)
        setCompetitorsState(persisted.competitors)
        setObservationsState(persisted.observations)
        setQuality(persisted.quality ?? emptyQuality)
      } else if (loaded.demoMode || staleDemo) {
        const demo = buildDemoDataset()
        setRecords(demo.records)
        setAdSpendState(demo.adSpend)
        setAliasesState(demo.aliases)
        setCompetitorsState(demo.competitors)
        setObservationsState(demo.observations)
        setQuality(rebuildQuality(demo.records, demo.adSpend, demo.aliases, { filesImported: 1, rowsRead: demo.records.length }))
        localStorage.setItem('smb.demoVersion', DEMO_VERSION)
      }
      setReady(true)
    })
  }, [])

  useEffect(() => {
    if (!ready) return
    saveSettings(settings)
    void savePersistedState({ records, adSpend, aliases, competitors, observations, quality })
  }, [ready, settings, records, adSpend, aliases, competitors, observations, quality])

  useEffect(() => {
    if (!ready) return
    saveConnectors(connectors)
  }, [ready, connectors])

  const analytics = useMemo(
    () =>
      computeAnalytics(applyAliases(records, aliases), adSpend, aliases, {
        month,
        platform,
        startDate: period.current.start || undefined,
        endDate: period.current.end || undefined,
        baselineStart: period.baseline?.start,
        baselineEnd: period.baseline?.end,
      }),
    [records, adSpend, aliases, month, platform, period.current.start, period.current.end, period.baseline?.start, period.baseline?.end],
  )

  async function runConnectorSync(id: ConnectorId, demo = false): Promise<SyncHistoryEntry> {
    const config = connectorsRef.current.find((item) => item.id === id)
    const at = new Date().toISOString()
    try {
      const payload = demo || !config ? buildDemoApiPayload(id, recordsRef.current) : await fetchConnectorPayload(config)
      const applied = applySyncedPayload(recordsRef.current, adsRef.current, payload)
      const nextQuality = qualityAfterSync(applied.records, applied.adSpend, aliasesRef.current, {
        recordsPulled: applied.recordsPulled,
        duplicatesRemoved: applied.duplicatesRemoved,
        refundUpdatesApplied: applied.refundUpdatesApplied,
      })
      setRecords(applied.records)
      setAdSpendState(applied.adSpend)
      setQuality(nextQuality)
      setSettingsState((prev) => ({ ...prev, demoMode: demo ? prev.demoMode : false }))
      const entry: SyncHistoryEntry = {
        id: `sync-${Date.now()}-${id}`,
        connectorId: id,
        at,
        recordsPulled: applied.recordsPulled,
        duplicatesSkipped: applied.duplicatesRemoved,
        ok: true,
        message: demo ? 'demo' : 'ok',
        demo,
      }
      setSyncHistory(appendSyncHistory(entry))
      setConnectorsState((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: demo ? 'demo' : 'connected',
                lastSyncAt: at,
                lastMessage: demo ? 'demo sync' : 'sync ok',
              }
            : item,
        ),
      )
      return entry
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const entry: SyncHistoryEntry = {
        id: `sync-${Date.now()}-${id}`,
        connectorId: id,
        at,
        recordsPulled: 0,
        duplicatesSkipped: 0,
        ok: false,
        message,
        demo,
      }
      setSyncHistory(appendSyncHistory(entry))
      setConnectorsState((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: 'error', lastMessage: message } : item)),
      )
      return entry
    }
  }

  useEffect(() => {
    if (!ready) return
    const timers = connectors
      .filter((item) => item.autoSync)
      .map((item) =>
        window.setInterval(() => {
          void runConnectorSync(item.id, item.status === 'demo' || !item.token)
        }, autoSyncMs(item.autoSyncInterval)),
      )
    return () => {
      timers.forEach((timer) => window.clearInterval(timer))
    }
  }, [ready, connectors])

  const value: StoreValue = {
    settings,
    setSettings: setSettingsState,
    records,
    adSpend,
    aliases,
    competitors,
    observations,
    quality,
    month,
    platform,
    period,
    setMonth,
    setPlatform,
    setPreset: (preset) => setPeriod(resolvePreset(preset)),
    setCustomRange: (current) =>
      setPeriod((prev) =>
        resolvePreset('custom', new Date(), {
          current,
          compareMode: prev.compareMode === 'yoy' ? 'yoy' : 'previous',
        }),
      ),
    setCompareRange: (baseline, compareMode = 'previous') =>
      setPeriod((prev) => ({
        ...prev,
        preset: prev.preset === 'all' ? 'custom' : prev.preset,
        baseline,
        compareMode: baseline ? compareMode : 'none',
      })),
    analytics,
    connectors,
    setConnectors: setConnectorsState,
    syncHistory,
    runConnectorSync,
    loadDemo: () => {
      const demo = buildDemoDataset()
      setRecords(demo.records)
      setAdSpendState(demo.adSpend)
      setAliasesState(demo.aliases)
      setCompetitorsState(demo.competitors)
      setObservationsState(demo.observations)
      setQuality(rebuildQuality(demo.records, demo.adSpend, demo.aliases, { filesImported: 1, rowsRead: demo.records.length }))
      setSettingsState((prev) => ({ ...prev, demoMode: true }))
      localStorage.setItem('smb.demoVersion', DEMO_VERSION)
    },
    clearAll: () => {
      setRecords([])
      setAdSpendState([])
      setAliasesState([])
      setCompetitorsState([])
      setObservationsState([])
      setQuality(emptyQuality)
      setSettingsState((prev) => ({ ...prev, demoMode: false }))
    },
    replaceImported: ({ records: nextRecords, adSpend: nextAds, quality: nextQuality }) => {
      setRecords(nextRecords)
      setAdSpendState(nextAds)
      setQuality(nextQuality)
      setSettingsState((prev) => ({ ...prev, demoMode: false }))
    },
    setAliases: setAliasesState,
    setAdSpend: setAdSpendState,
    setCompetitors: setCompetitorsState,
    setObservations: setObservationsState,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('Store missing')
  return value
}
