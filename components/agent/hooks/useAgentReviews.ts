// components/agent/hooks/useAgentReviews.ts
// 逐条用户评价：只读网关 canonical 事件索引（/api/v1/reputation-lens/:chain/:agentId/reviews）。
// 不再直连 ReputationRegistry（历史实现为 legacy ABI，且 canonical 的 getSummary 要求显式 clients）。
'use client'

import { useQuery } from '@tanstack/react-query'
import { gatewayFetch } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

export interface AgentReview {
  /** 提交反馈的钱包地址 */
  client: string
  /** 该 client 下的反馈索引（canonical 0-based） */
  index: number
  /** 0–100 分（value / 10^valueDecimals） */
  score: number
  tag1: string
  tag2: string
  isRevoked: boolean
  createdAt: string
}

export interface UseAgentReviewsOptions {
  /** 最多返回的反馈条数，默认 50（网关上限 200）。 */
  limit?: number
}

export function useAgentReviews(
  chain: SubscriptionChainKey,
  agentId: number | string,
  options: UseAgentReviewsOptions = {},
) {
  const { limit = 50 } = options

  return useQuery({
    queryKey: ['agentReviews', chain, String(agentId), limit],
    queryFn: async (): Promise<AgentReview[]> => {
      const res = await gatewayFetch(
        `/api/v1/reputation-lens/${encodeURIComponent(chain)}/${encodeURIComponent(String(agentId))}/reviews?limit=${limit}`,
      )
      if (!res.ok) throw new Error(`HTTP_${res.status}`)
      const body = (await res.json().catch(() => ({}))) as { reviews?: unknown }
      return Array.isArray(body.reviews) ? (body.reviews as AgentReview[]) : []
    },
    enabled: Number(agentId) > 0,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  })
}
