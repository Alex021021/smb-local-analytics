import type { RecordStatus } from '../types'

export function parseStatus(value: string, flowType = ''): RecordStatus {
  const text = `${value} ${flowType}`.trim()
  if (!text) return 'unknown'
  if (/退款|已退|refund/i.test(text)) return 'refunded'
  if (/撤销|取消|关闭|cancel/i.test(text)) return 'cancelled'
  if (/已核销|已消费|已使用|核销成功|已结算|verified|consumed/i.test(text)) return 'verified'
  if (/待核销|未核销|待使用|已支付|已售|sold|paid|待消费/i.test(text)) return 'sold'
  if (/待支付|未支付|pending/i.test(text)) return 'pending'
  return 'unknown'
}

export function isRefundLike(status: RecordStatus): boolean {
  return status === 'refunded' || status === 'cancelled'
}

export function statusRank(status: RecordStatus): number {
  switch (status) {
    case 'refunded':
    case 'cancelled':
      return 4
    case 'verified':
      return 3
    case 'sold':
      return 2
    case 'pending':
      return 1
    default:
      return 0
  }
}
