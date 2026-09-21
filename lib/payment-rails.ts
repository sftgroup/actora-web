// ---------------------------------------------------------------------------
// Actora — 支付轨能力探测（公开只读）
// ---------------------------------------------------------------------------
// 网关 `GET /api/v1/payments/info` 已公开返回每条轨的启用状态，其中
// `rails.fiat.enabled` 等价于「STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET 是否配置」
// （见 gateway/src/routes/payments.ts 与 gateway/src/routes/fiat.ts 的 503 语义）。
// 前端据此隐藏 / 置灰未开通的卡支付入口，避免用户点了按钮才拿到 503。
//
// 兜底策略：探测不到（网关不可达 / 非 2xx / 响应缺字段）时一律视为「未开通」
// （fail-closed）。露出一个必然 503 的入口比少露一个入口更糟；而链上轨不依赖
// 任何可选配置，不受本探测影响。
// ---------------------------------------------------------------------------

import { gatewayFetch } from '@/lib/gateway'

/** 解析 /api/v1/payments/info 响应中的 fiat 轨状态（字段缺失 = 未开通）。 */
export function parseFiatAvailable(payload: unknown): boolean {
  const rails = (payload as { rails?: { fiat?: { enabled?: unknown } } } | null | undefined)?.rails
  return rails?.fiat?.enabled === true
}

/** 查询网关 fiat（Stripe 卡支付）是否已开通；请求失败返回 false，不抛错。 */
export async function fetchFiatAvailable(): Promise<boolean> {
  try {
    const res = await gatewayFetch('/api/v1/payments/info')
    if (!res.ok) return false
    return parseFiatAvailable(await res.json())
  } catch {
    return false
  }
}
