import type { NormalizedRecord, ProductAlias } from '../types'

export function applyAliases(records: NormalizedRecord[], aliases: ProductAlias[]): NormalizedRecord[] {
  return records.map((record) => {
    const name = record.productName || record.skuName
    const hit = aliases.find(
      (alias) =>
        alias.canonical === name ||
        alias.aliases.some((item) => item === name || name.includes(item) || item.includes(name)),
    )
    return {
      ...record,
      aliasName: hit?.canonical || name,
    }
  })
}

export function collectProductNames(records: NormalizedRecord[]): string[] {
  return [...new Set(records.map((record) => record.productName || record.skuName).filter(Boolean))].sort()
}
