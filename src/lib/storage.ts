import type {
  AdSpendEntry,
  AppSettings,
  Competitor,
  CompetitorObservation,
  DataQualityReport,
  NormalizedRecord,
  ProductAlias,
} from '../types'

const DB_NAME = 'smb-local-analytics'
const DB_VERSION = 1

export interface PersistedState {
  records: NormalizedRecord[]
  adSpend: AdSpendEntry[]
  aliases: ProductAlias[]
  competitors: Competitor[]
  observations: CompetitorObservation[]
  quality: DataQualityReport | null
}

const SETTINGS_KEY = 'smb.settings.v1'

export const defaultSettings: AppSettings = {
  lang: 'zh',
  apiKey: '',
  allowPaidModels: false,
  demoMode: true,
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return defaultSettings
    return { ...defaultSettings, ...(JSON.parse(raw) as AppSettings) }
  } catch {
    return defaultSettings
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function loadPersistedState(): Promise<PersistedState | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readonly')
    const request = tx.objectStore('state').get('app')
    request.onsuccess = () => resolve((request.result as PersistedState | undefined) ?? null)
    request.onerror = () => reject(request.error)
  })
}

export async function savePersistedState(state: PersistedState): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite')
    tx.objectStore('state').put(state, 'app')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
