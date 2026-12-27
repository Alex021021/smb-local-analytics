import type { ColumnMapping, MappingCacheEntry, Platform } from '../types'
import { headerHash } from './hash'

const STORAGE_KEY = 'smb.mappingCache.v1'

function readAll(): MappingCacheEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as MappingCacheEntry[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeAll(entries: MappingCacheEntry[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
}

export function lookupMapping(platform: Platform, headers: string[]): MappingCacheEntry | undefined {
  const hash = headerHash(headers)
  return readAll().find((entry) => entry.platform === platform && entry.headerHash === hash)
}

export function saveMapping(
  platform: Platform,
  headers: string[],
  mapping: ColumnMapping,
  centsToYuan: boolean,
): MappingCacheEntry {
  const hash = headerHash(headers)
  const next: MappingCacheEntry = {
    platform,
    headerHash: hash,
    mapping,
    centsToYuan,
    updatedAt: new Date().toISOString(),
  }
  const rest = readAll().filter((entry) => !(entry.platform === platform && entry.headerHash === hash))
  writeAll([next, ...rest].slice(0, 80))
  return next
}

export function listMappings(): MappingCacheEntry[] {
  return readAll()
}
