import {
  createContext,
  useContext,
  useEffect,
  useMemo,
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
  setMonth: (month: string) => void
  setPlatform: (platform: Platform | 'all') => void
  analytics: AnalyticsResult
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
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const loaded = loadSettings()
    setSettingsState(loaded)
    void loadPersistedState().then((persisted) => {
      const demoVersion = localStorage.getItem('smb.demoVersion')
      const staleDemo = loaded.demoMode && demoVersion !== '3'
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
        localStorage.setItem('smb.demoVersion', '3')
      }
      setReady(true)
    })
  }, [])

  useEffect(() => {
    if (!ready) return
    saveSettings(settings)
    void savePersistedState({ records, adSpend, aliases, competitors, observations, quality })
  }, [ready, settings, records, adSpend, aliases, competitors, observations, quality])

  const analytics = useMemo(
    () => computeAnalytics(applyAliases(records, aliases), adSpend, aliases, { month, platform }),
    [records, adSpend, aliases, month, platform],
  )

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
    setMonth,
    setPlatform,
    analytics,
    loadDemo: () => {
      const demo = buildDemoDataset()
      setRecords(demo.records)
      setAdSpendState(demo.adSpend)
      setAliasesState(demo.aliases)
      setCompetitorsState(demo.competitors)
      setObservationsState(demo.observations)
      setQuality(rebuildQuality(demo.records, demo.adSpend, demo.aliases, { filesImported: 1, rowsRead: demo.records.length }))
      setSettingsState((prev) => ({ ...prev, demoMode: true }))
      localStorage.setItem('smb.demoVersion', '3')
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
