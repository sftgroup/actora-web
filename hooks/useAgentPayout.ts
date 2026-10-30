// ---------------------------------------------------------------------------
// Actora — useAgentPayout（072 收款地址自助管理）
// ---------------------------------------------------------------------------
//   GET /api/v1/agents/:chain/:agentId/payout   公开读
//   PUT /api/v1/agents/:chain/:agentId/payout   owner 可写（Bearer JWT）
//
// 语义（与网关一致）：payoutAddress 是「按次付费 / 订阅 x402」的收款方。
// 置空 = 撤回收款意图 —— 此后该 agent 不再生成 402，直接 409，**不会回落到
// 平台代收**。所以清除操作在 UI 上要显式二次确认。
//
// source：
//   configured  开发者显式配置
//   owner       未显式配置，索引器按 owner 兜底
//   platform    自营（负 ID）agent 回落到平台钱包
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetch, gatewayFetchAuthed } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

export type PayoutSource = 'configured' | 'owner' | 'platform' | null

export interface AgentPayout {
  chain: string
  agentId: number
  /** null = 未配置或撤回收款意图（source='platform' 时也为 null）。 */
  payoutAddress: string | null
  payTo: string | null
  source: PayoutSource
}

export class AgentPayoutError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code)
    this.name = 'AgentPayoutError'
  }
}

/** agentId 允许负数（自营 agent chain='central'）。 */
export function parsePayoutAgentId(input: string | number | null | undefined): number | null {
  const raw = String(input ?? '').trim()
  if (!/^-?\d+$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : null
}

function errorFromBody(body: unknown, status: number): AgentPayoutError {
  const code = (body as { error?: unknown } | null)?.error
  return new AgentPayoutError(typeof code === 'string' && code ? code : `HTTP_${status}`, status)
}

export interface UseAgentPayoutReturn {
  agentId: number | null
  payout: AgentPayout | null
  isLoading: boolean
  isSaving: boolean
  error: string | null
  refetch: () => Promise<AgentPayout | null>
  /** address: 合法 EVM 地址；null = 清除收款意图（不再生成 402）。 */
  save: (address: string | null) => Promise<AgentPayout>
  clearError: () => void
}

export function useAgentPayout(
  chain: SubscriptionChainKey,
  agentIdInput: string | number | null | undefined,
  accessToken: string | null,
): UseAgentPayoutReturn {
  const agentId = parsePayoutAgentId(agentIdInput)

  const [payout, setPayout] = useState<AgentPayout | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async (): Promise<AgentPayout | null> => {
    if (agentId === null) {
      setPayout(null)
      return null
    }
    setIsLoading(true)
    try {
      const res = await gatewayFetch(`/api/v1/agents/${chain}/${agentId}/payout`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const parsed: AgentPayout = {
        chain: String((body as any).chain ?? chain),
        agentId: Number((body as any).agentId ?? agentId),
        payoutAddress: (body as any).payoutAddress ?? null,
        payTo: (body as any).payTo ?? null,
        source: ((body as any).source ?? null) as PayoutSource,
      }
      setPayout(parsed)
      return parsed
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NETWORK')
      setPayout(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [chain, agentId])

  useEffect(() => {
    setError(null)
    void refetch()
  }, [refetch])

  const save = useCallback(
    async (address: string | null): Promise<AgentPayout> => {
      setError(null)
      if (agentId === null) {
        setError('INVALID_AGENT_ID')
        throw new AgentPayoutError('INVALID_AGENT_ID', 400)
      }
      if (!accessToken) {
        setError('UNAUTHORIZED')
        throw new AgentPayoutError('UNAUTHORIZED', 401)
      }

      setIsSaving(true)
      try {
        const normalized = address === null ? null : String(address).trim().toLowerCase()
        const res = await gatewayFetchAuthed(`/api/v1/agents/${chain}/${agentId}/payout`, {
          method: 'PUT',
          token: accessToken,
          body: { payoutAddress: normalized },
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(body, res.status)
        const saved: AgentPayout = {
          chain: String((body as any).chain ?? chain),
          agentId: Number((body as any).agentId ?? agentId),
          payoutAddress: (body as any).payoutAddress ?? null,
          payTo: (body as any).payoutAddress ?? null,
          source: (body as any).payoutAddress ? 'configured' : null,
        }
        setPayout(saved)
        return saved
      } catch (err) {
        const e = err instanceof AgentPayoutError ? err : new AgentPayoutError('NETWORK', 0)
        setError(e.code)
        throw e
      } finally {
        setIsSaving(false)
      }
    },
    [agentId, chain, accessToken],
  )

  const clearError = useCallback(() => setError(null), [])

  return { agentId, payout, isLoading, isSaving, error, refetch, save, clearError }
}
