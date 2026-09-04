// hooks/user/useCentralSubscriptions.ts — 钱包的链下订阅（fiat/x402）
// 中心化 Agent（负 ID）的订阅记录存在 fiat_subscriptions 表，由网关
// /api/v1/fiat/subscriptions 提供；前端合并到订阅列表实现无感展示与续订。
'use client'

import { useQuery } from '@tanstack/react-query'
import { useAccount } from 'wagmi'
import { GATEWAY_URL } from '@/lib/gateway'

export interface CentralSubscription {
  id: number
  agentId: number
  planId: number | null
  provider: string
  status: string
  currency: string
  amountCents: number
  period: string | null
  startsAt: string | null
  expiresAt: string | null
  createdAt: string
}

function mapRow(s: any): CentralSubscription {
  return {
    id: Number(s.id),
    agentId: Number(s.agent_id),
    planId: s.plan_id == null ? null : Number(s.plan_id),
    provider: s.provider,
    status: s.status,
    currency: s.currency,
    amountCents: Number(s.amount_cents || 0),
    period: s.period,
    startsAt: s.starts_at,
    expiresAt: s.expires_at,
    createdAt: s.created_at,
  }
}

export function useCentralSubscriptions() {
  const { address, isConnected } = useAccount()

  const query = useQuery({
    queryKey: ['centralSubscriptions', address],
    queryFn: async (): Promise<CentralSubscription[]> => {
      if (!address) return []
      const res = await fetch(
        `${GATEWAY_URL}/api/v1/fiat/subscriptions?subscriber=${encodeURIComponent(address)}`
      )
      if (!res.ok) return []
      const data = await res.json()
      return (data.subscriptions || []).map(mapRow)
    },
    enabled: !!address && isConnected,
    staleTime: 60_000,
  })

  return {
    centralSubscriptions: query.data || [],
    isLoading: query.isLoading,
    refetch: () => query.refetch(),
  }
}

/** 取中心化 Agent 的默认（首个启用）订阅计划，供订阅卡片续订使用。 */
export async function fetchCentralPlan(agentId: number): Promise<{
  planId: number
  priceWei: bigint
  period: string
} | null> {
  try {
    const res = await fetch(`${GATEWAY_URL}/api/v1/agents/${agentId}`)
    if (!res.ok) return null
    const data = await res.json()
    const plan = (data.subscriptionPlans || [])[0]
    if (!plan) return null
    return {
      planId: Number(plan.planId),
      priceWei: BigInt(plan.price || 0),
      period: plan.period || 'month',
    }
  } catch {
    return null
  }
}
