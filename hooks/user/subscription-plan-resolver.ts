// hooks/user/subscription-plan-resolver.ts
// P5 拆分：由链上订阅反查 planId（计划/周期解析，纯异步函数，无 React 状态）。
import { parseSubscriptionChain, normalizePayToken } from '@/lib/contract-addresses'
import { GATEWAY_URL } from '@/lib/gateway'

/**
 * 由链上订阅反查 planId —— v3 `Subscription` 结构体不含 planId，`subscribe(planId)` 也不落库，
 * 而自动续订必须按 (agentId, planId) 定位登记行。计划一经创建不可修改（合约只有 `createPlan`，
 * 无 `updatePlan`/`deactivatePlan`），且订阅的 `period` / `amountPaid` / `payToken` 就是订阅当时计划里的
 * `period` / `price` / `payToken`，因此在**该 agent 在该链的计划集合**里按这三者反查是等价的：
 * 命中即同一计划内容（同价同周期同币命中多条时取任一，续订扣款金额、周期与资产完全一致）。
 *
 * `payToken` 必须参与反查键：同一 agent 同一链上可以存在「价格 + 周期完全相同、仅计价币不同」
 * 的两个计划（合约不禁止），只按 (period, price) 反查会命中错的那个 ⇒ 按错的精度展示、
 * 并按错的资产调 `processPayment` / 建自动续订 session。两侧表示先经 `normalizePayToken` 归一
 * （链上原生币是 ZERO_ADDRESS，网关对计划对外是 `'native'`）。
 *
 * 计划数据取自网关（由事件索引器同步的 `subscription_plans`），**必须带 chain**：
 * plan_id 只在链内唯一，不带链会串到别的链的计划上。
 * 返回 null = 未匹配到（计划已下架 / 索引未同步 / 传参有误），调用方应放弃自动续订入口而不是猜。
 */
export async function resolvePlanIdForSubscription(opts: {
  chain: string
  agentId: number
  period: string
  amountPaid: bigint | string
  /** 订阅的计价币：链上 `payToken`（原生币为 ZERO_ADDRESS）。缺省按原生币处理。 */
  payToken?: string | null
}): Promise<number | null> {
  const chainKey = parseSubscriptionChain(opts.chain)
  const wantPeriod = String(opts.period ?? '')
  if (!opts.agentId || !wantPeriod) return null
  let wantPrice: bigint
  try {
    wantPrice = BigInt(opts.amountPaid?.toString() ?? '0')
  } catch {
    return null
  }
  const wantToken = normalizePayToken(opts.payToken)

  try {
    const res = await fetch(`${GATEWAY_URL}/api/v1/agents/${opts.agentId}?chain=${encodeURIComponent(chainKey)}`)
    if (!res.ok) return null
    const data = await res.json()
    const plans: any[] = data?.subscriptionPlans ?? []
    const hit = plans.find((p) => {
      if (String(p?.period ?? '') !== wantPeriod) return false
      if (normalizePayToken(p?.payToken) !== wantToken) return false
      try { return BigInt(String(p?.price ?? '0')) === wantPrice } catch { return false }
    })
    const planId = hit ? Number(hit.planId) : NaN
    return Number.isFinite(planId) && planId > 0 ? planId : null
  } catch {
    return null
  }
}
