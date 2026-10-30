// ---------------------------------------------------------------------------
// Actora — useAgentPublish（075 一源多发）
// ---------------------------------------------------------------------------
//   GET /api/v1/agents/:chain/:agentId/publish-plan   公开读
//
// 网关只负责把「单一描述源」翻译成各渠道物料，不代开发者向第三方平台发请求。
// 因此这里没有「发布」按钮，只有「复制物料」，由开发者自行粘贴到目标平台。
//
// status:
//   ready    物料已就绪（artifact 可直接使用）
//   blocked  缺少必要条件（NO_A2A_ENDPOINT / NO_MCP_ENDPOINT / NO_PAYOUT_ADDRESS）
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetch } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

export type PublishTargetId = 'a2a' | 'mcp' | 'cursor' | 'x402' | 'openai' | 'claude' | 'virtuals'
export type PublishMode = 'auto' | 'manual'
export type PublishStatus = 'ready' | 'blocked'

export interface PublishTarget {
  id: PublishTargetId
  label: string
  mode: PublishMode
  status: PublishStatus
  reason?: string
  artifact: Record<string, unknown>
  notes: string
}

export interface PublishPlan {
  chain: string
  agentId: number
  agent: { name: string; description: string; owner: string; tags: string[]; origin: string }
  card: Record<string, unknown>
  targets: PublishTarget[]
  generatedAt: string
}

export interface UseAgentPublishReturn {
  plan: PublishPlan | null
  isLoading: boolean
  /** null = 无错误；'AGENT_NOT_FOUND' / 'NETWORK' 等。 */
  error: string | null
  refetch: () => Promise<PublishPlan | null>
}

export function useAgentPublish(
  chain: SubscriptionChainKey | '' | null | undefined,
  agentId: number | null | undefined,
): UseAgentPublishReturn {
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async (): Promise<PublishPlan | null> => {
    if (!chain || !agentId) {
      setPlan(null)
      return null
    }
    setIsLoading(true)
    setError(null)
    try {
      const res = await gatewayFetch(`/api/v1/agents/${chain}/${agentId}/publish-plan`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(String((body as any)?.error ?? `HTTP_${res.status}`))
        setPlan(null)
        return null
      }
      const parsed = body as PublishPlan
      setPlan(parsed)
      return parsed
    } catch {
      setError('NETWORK')
      setPlan(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [chain, agentId])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { plan, isLoading, error, refetch }
}
