export function fnv1a(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function normalizeHeader(header: string): string {
  return header.replace(/\s+/g, '').replace(/^\uFEFF/, '').trim()
}

export function headerHash(headers: string[]): string {
  const normalized = headers
    .map(normalizeHeader)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
  return fnv1a(normalized.join('|'))
}

export function datasetHash(payload: unknown): string {
  return fnv1a(JSON.stringify(payload))
}
