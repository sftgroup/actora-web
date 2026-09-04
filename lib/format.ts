// ---------------------------------------------------------------------------
// AgentX — 金额展示工具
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
