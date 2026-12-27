const ID_HEADER_HINTS = [
  '订单',
  '券码',
  '券号',
  '券id',
  '核销记录',
  '套餐id',
  '商品id',
  'sku',
  'id',
  '编号',
]

export function isIdHeader(header: string): boolean {
  const normalized = header.replace(/\s+/g, '').toLowerCase()
  return ID_HEADER_HINTS.some((hint) => normalized.includes(hint.toLowerCase()))
}

export function preserveId(value: unknown, formatted?: string): string {
  const formattedText = (formatted ?? '').trim()
  if (formattedText && !/e\+/i.test(formattedText)) {
    return formattedText.replace(/\.0+$/, '')
  }

  if (typeof value === 'number') {
    if (Number.isSafeInteger(value)) return String(value)
    if (formattedText) return formattedText
    return value.toLocaleString('fullwide', { useGrouping: false })
  }

  const text = String(value ?? '').trim()
  if (/e\+/i.test(text)) {
    const asNumber = Number(text)
    if (Number.isFinite(asNumber) && Number.isSafeInteger(asNumber)) {
      return String(asNumber)
    }
  }
  return text.replace(/\.0+$/, '')
}

export function looksTruncatedId(value: string): boolean {
  return /e\+/i.test(value) || (/\d{16,}/.test(value) === false && /^\d+\.?\d*e/i.test(value))
}
