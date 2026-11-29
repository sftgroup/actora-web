// ---------------------------------------------------------------------------
// Actora — useAgentPlatformLlm（P6 平台 LLM 兜底）
// ---------------------------------------------------------------------------
//   GET /api/v1/agents/:chain/:agentId/platform-llm   公开读
//   PUT /api/v1/agents/:chain/:agentId/platform-llm   owner 可写（Bearer JWT）
//
// 语义：开发者未配置默认 BYOK Key 时，是否允许平台模型代为执行调用。
// token 计入 agent 所有者租户（usage_logs.key_source='platform_agent'），
// 不向游客收费；dailyLimit 是 UTC 自然日的调用次数上限，0 = 不设上限。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetch, gatewayFetchAuthed } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

export interface AgentPlatformLlm {
  chain: string
  agentId: number
  enabled: boolean
  /** null = 使用平台默认模型。 */
  model: string | null
  dailyLimit: number
}

export class AgentPlatformLlmError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code)
    this.name = 'AgentPlatformLlmError'
  }
}

function errorFromBody(body: unknown, status: number): AgentPlatformLlmError {
  const code = (body as { error?: unknown } | null)?.error
  return new AgentPlatformLlmError(typeof code === 'string' && code ? code : `HTTP_${status}`, status)
}

function parse(body: unknown, chain: string, agentId: number): AgentPlatformLlm {
  const b = (body ?? {}) as Record<string, unknown>
  return {
    chain: String(b.chain ?? chain),
    agentId: Number(b.agentId ?? agentId),
    enabled: Boolean(b.enabled),
    model: typeof b.model === 'string' && b.model.trim() ? b.model.trim() : null,
    dailyLimit: Number(b.dailyLimit ?? 0),
  }
}

interface UseAgentPlatformLlmReturn {
  settings: AgentPlatformLlm | null
  isLoading: boolean
  isSaving: boolean
  error: string | null
  refetch: () => Promise<AgentPlatformLlm | null>
  save: (patch: {
    enabled?: boolean
    model?: string | null
    dailyLimit?: number
  }) => Promise<AgentPlatformLlm>
  clearError: () => void
}

export function useAgentPlatformLlm(
  chain: SubscriptionChainKey | 'central',
  agentId: number | null,
  accessToken: string | null,
): UseAgentPlatformLlmReturn {
  const [settings, setSettings] = useState<AgentPlatformLlm | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async (): Promise<AgentPlatformLlm | null> => {
    if (agentId === null) {
      setSettings(null)
      return null
    }
    setIsLoading(true)
    try {
      const res = await gatewayFetch(`/api/v1/agents/${chain}/${agentId}/platform-llm`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const parsed = parse(body, chain, agentId)
      setSettings(parsed)
      return parsed
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NETWORK')
      setSettings(null)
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
    async (patch: { enabled?: boolean; model?: string | null; dailyLimit?: number }) => {
      setError(null)
      if (agentId === null) {
        setError('INVALID_PARAMS')
        throw new AgentPlatformLlmError('INVALID_PARAMS', 400)
      }
      if (!accessToken) {
        setError('UNAUTHORIZED')
        throw new AgentPlatformLlmError('UNAUTHORIZED', 401)
      }
      setIsSaving(true)
      try {
        const res = await gatewayFetchAuthed(`/api/v1/agents/${chain}/${agentId}/platform-llm`, {
          method: 'PUT',
          token: accessToken,
          body: patch,
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(body, res.status)
        const saved = parse(body, chain, agentId)
        setSettings(saved)
        return saved
      } catch (err) {
        const e = err instanceof AgentPlatformLlmError ? err : new AgentPlatformLlmError('NETWORK', 0)
        setError(e.code)
        throw e
      } finally {
        setIsSaving(false)
      }
    },
    [agentId, chain, accessToken],
  )

  const clearError = useCallback(() => setError(null), [])

  return { settings, isLoading, isSaving, error, refetch, save, clearError }
}
