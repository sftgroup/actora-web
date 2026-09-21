// ---------------------------------------------------------------------------
// Actora — 金额展示工具
// ---------------------------------------------------------------------------
// wei → OXA 展示口径（全库统一）：
//   ≥1000 → 整数；≥1 → 3 位小数；否则 → 6 位小数。
// ---------------------------------------------------------------------------

/** wei → OXA 展示字符串（null/undefined/空 → '0'）。 */
export function formatOxa(wei: string | number | bigint | null | undefined): string {
  if (wei === null || wei === undefined || wei === '') return '0'
  const n = Number(wei) / 1e18
  return n >= 1000 ? n.toFixed(0) : n >= 1 ? n.toFixed(3) : n.toFixed(6)
}

/** 地址/哈希截断展示（默认前缀 6 位 + 后缀 4 位）；空值 → ''。 */
export function shortAddress(address?: string | null, opts?: { lead?: number; tail?: number }): string {
  if (!address) return ''
  const lead = opts?.lead ?? 6
  const tail = opts?.tail ?? 4
  return `${address.slice(0, lead)}...${address.slice(-tail)}`
}

/** 秒级时间戳（number / bigint）→ 本地日期（zh-CN）。 */
export function formatTimestampDate(timestamp: number | bigint): string {
  return new Date(Number(timestamp) * 1000).toLocaleDateString('zh-CN')
}

/** ISO 字符串 / 毫秒时间戳 → 本地日期时间；空值 → '—'。 */
export function formatDateTime(value: string | number | null | undefined): string {
  return value ? new Date(value).toLocaleString() : '—'
}
