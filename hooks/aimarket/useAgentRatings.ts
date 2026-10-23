// hooks/aimarket/useAgentRatings.ts
// 市场卡片的分批量评分：只读网关 reputation-lens（综合分 = 0.7×O + 0.3×S）。
// 不再直连 ReputationRegistry —— 旧实现用的 legacy `getReputationSummaryDetailed`
// 在 official canonical 合约上不存在，且地址依赖未配置的 NEXT_PUBLIC_* 变量。
'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { gatewayFetch } from '@/lib/gateway'

export interface AgentRatingRef {
  id: number
  chain: string
  /** 中心化 agent 没有链上声誉，直接显示「—」。 */
  source?: 'chain' | 'central'
}

export interface AgentRating {
  count: number
  /** 百分制分数字符串，无数据时为 "—" */
  rating: string
}

export interface UseAgentRatingsReturn {
  ratings: Record<number, AgentRating>
  isLoading: boolean
}

const EMPTY: AgentRating = { count: 0, rating: '—' }

export function useAgentRatings(agents: AgentRatingRef[]): UseAgentRatingsReturn {
  // 依赖用稳定字符串，避免每次渲染因新数组引用而重复请求。
  const key = useMemo(
    () => agents.map((a) => `${a.chain}:${a.id}:${a.source ?? 'chain'}`).join(','),
    [agents],
  )

  const { data, isLoading } = useQuery({
    queryKey: ['agentRatings', key],
    queryFn: async (): Promise<Record<number, AgentRating>> => {
      const map: Record<number, AgentRating> = {}
      await Promise.all(
        agents.map(async (agent) => {
          if (agent.id <= 0 || (agent.source ?? 'chain') !== 'chain') {
            map[agent.id] = EMPTY
            return
          }
          try {
            const res = await gatewayFetch(
              `/api/v1/reputation-lens?chain=${encodeURIComponent(agent.chain)}&agentId=${agent.id}`,
            )
            if (!res.ok) {
              map[agent.id] = EMPTY
              return
            }
            const body = (await res.json().catch(() => ({}))) as {
              composite?: unknown
              subjective?: { sampleCount?: unknown }
            }
            const composite = typeof body.composite === 'number' ? body.composite : null
            map[agent.id] = {
              count: Number(body.subjective?.sampleCount ?? 0) || 0,
              rating: composite === null ? '—' : (composite * 100).toFixed(1),
            }
          } catch {
            map[agent.id] = EMPTY
          }
        }),
      )
      return map
    },
    enabled: agents.some((a) => a.id > 0 && (a.source ?? 'chain') === 'chain'),
    staleTime: 2 * 60 * 1000,
  })

  return {
    ratings: data || {},
    isLoading,
  }
}
