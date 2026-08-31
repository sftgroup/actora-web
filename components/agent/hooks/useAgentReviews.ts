// components/agent/hooks/useAgentReviews.ts
// 遍历 Agent 的所有 client，逐条读取 ReputationRegistry 上的反馈（getClients → getLastIndex → readFeedback）。
'use client'

import { useQuery } from '@tanstack/react-query'
import { useReputation, type Feedback } from './useReputation'

export interface AgentReview extends Feedback {
  /** 提交反馈的 client 地址 */
  client: string
  /** 该 client 下的反馈索引（合约索引从 1 开始） */
  index: number
}

export interface UseAgentReviewsOptions {
  /** 最多返回的反馈条数，默认 50 */
  limit?: number
}

/**
 * 获取 Agent 的逐条评价列表。已撤销(isRevoked)的反馈不会被跳过，交由 UI 层标注。
 */
export function useAgentReviews(agentId: number, options: UseAgentReviewsOptions = {}) {
  const { limit = 50 } = options
  const { getAgentClients, getLastFeedbackIndex, getFeedback } = useReputation()

  return useQuery({
    queryKey: ['agentReviews', agentId, limit],
    queryFn: async (): Promise<AgentReview[]> => {
      if (!agentId || agentId <= 0) return []

      const clients = await getAgentClients(agentId)
      const reviews: AgentReview[] = []

      for (const client of clients) {
        if (reviews.length >= limit) break
        const lastIndex = await getLastFeedbackIndex(agentId, client)
        // 合约索引从 1 开始
        for (let index = 1; index <= lastIndex; index++) {
          if (reviews.length >= limit) break
          const feedback = await getFeedback(agentId, client, index)
          if (!feedback) continue
          reviews.push({ ...feedback, client, index })
        }
      }

      return reviews
    },
    enabled: !!agentId && agentId > 0,
    staleTime: 2 * 60 * 1000, // 2分钟
    gcTime: 10 * 60 * 1000, // 10分钟
  })
}
