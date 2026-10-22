// ---------------------------------------------------------------------------
// Actora — useAgentReputation
// ---------------------------------------------------------------------------
// P3.2/P3.7：只读网关 `/api/v1/reputation-lens`（不读 legacy 合约）。
// 返回三层数据：
//   objective  —— 付款信誉（0–1）
//   subjective —— 用户评价（0–1）
//   composite  —— 综合分（0.7×O + 0.3×S，0–1）
//   confidence —— none | low | medium | high
//   reviewCount —— 主观评价样本量
// 两侧都无数据时 confidence='none'，页面展示「暂无数据」而非 0 分。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetch } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import { parseClaimAgentId } from './useAgentClaim'

export type ReputationConfidence = 'none' | 'low' | 'medium' | 'high'

interface ReputationLensResponse {
  chain: string
  agentId: number
  objective: { value: number | null; sampleCount: number; source: 'oracle' }
  subjective: { value: number | null; sampleCount: number }
  composite: number | null
  confidence: ReputationConfidence
  whitelistVersion: number | null
  oracleAvailable?: boolean
  updatedAt: string
}

export interface AgentReputation {
  objective: number | null
  subjective: number | null
  composite: number | null
  confidence: ReputationConfidence
  whitelistVersion: number | null
  reviewCount: number
  objectiveSampleCount: number
  updatedAt: string | null
}

export interface UseAgentReputationReturn {
  data: AgentReputation | null
  isLoading: boolean
  error: string | null
  refetch: () => Promise<AgentReputation | null>
}

function normalize(body: ReputationLensResponse): AgentReputation {
  return {
    objective: body.objective?.value ?? null,
    subjective: body.subjective?.value ?? null,
    composite: body.composite ?? null,
    confidence: body.confidence ?? 'none',
    whitelistVersion: body.whitelistVersion ?? null,
    reviewCount: body.subjective?.sampleCount ?? 0,
    objectiveSampleCount: body.objective?.sampleCount ?? 0,
    updatedAt: body.updatedAt ?? null,
  }
}

export function useAgentReputation(
  chain: SubscriptionChainKey,
  agentIdInput: string | number | bigint | null | undefined,
): UseAgentReputationReturn {
  const agentId = parseClaimAgentId(agentIdInput)
  const [data, setData] = useState<AgentReputation | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async (): Promise<AgentReputation | null> => {
    if (agentId === null) {
      setData(null)
      return null
    }
    setIsLoading(true)
    try {
      const res = await gatewayFetch(
        `/api/v1/reputation-lens?chain=${encodeURIComponent(chain)}&agentId=${agentId}`,
      )
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          typeof (body as { error?: unknown }).error === 'string'
            ? String((body as { error: string }).error)
            : `HTTP_${res.status}`,
        )
      }
      const parsed = normalize(body as ReputationLensResponse)
      setData(parsed)
      return parsed
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NETWORK')
      setData(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [chain, agentId])

  useEffect(() => {
    setError(null)
    void refetch()
  }, [refetch])

  return { data, isLoading, error, refetch }
}
