// ---------------------------------------------------------------------------
// Actora — useTenantEndpoints（T7 端点健康度聚合）
// ---------------------------------------------------------------------------
//   GET /api/v1/tenant/endpoints   当前钱包名下全部 agent 的端点 + 探活状态
//
// 与 useAgentDetail 的单 agent 视图互补：这里是 owner 维度的一次性汇总，
// 用于开发者控制台首屏判断「我的所有端点现在是否健康」。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetchAuthed } from '@/lib/gateway'

export type TenantEndpointStatus = 'pending' | 'live' | 'failed' | 'delisted'

export interface TenantEndpoint {
  chain: string
  agentId: number
  agentName: string
  agentSource: string
  agentActive: boolean
  kind: string
  url: string
  protocolVersion: string
  isPrimary: boolean
  status: TenantEndpointStatus
  probeResult: unknown
  probedAt: string | null
  retryAfter: string | null
}

export interface TenantEndpointSummary {
  total: number
  live: number
  failed: number
  pending: number
  delisted: number
  lastProbeAt: string | null
}

export interface UseTenantEndpointsReturn {
  summary: TenantEndpointSummary
  endpoints: TenantEndpoint[]
  isLoading: boolean
  error: string | null
  refetch: () => Promise<void>
}

const EMPTY_SUMMARY: TenantEndpointSummary = {
  total: 0,
  live: 0,
  failed: 0,
  pending: 0,
  delisted: 0,
  lastProbeAt: null,
}

function mapEndpoint(raw: any): TenantEndpoint {
  return {
    chain: String(raw.chain ?? ''),
    agentId: Number(raw.agent_id ?? 0),
    agentName: String(raw.agent_name ?? ''),
    agentSource: String(raw.agent_source ?? ''),
    agentActive: Boolean(raw.agent_active),
    kind: String(raw.kind ?? ''),
    url: String(raw.url ?? ''),
    protocolVersion: String(raw.protocol_version ?? ''),
    isPrimary: Boolean(raw.is_primary),
    status: (raw.status ?? 'pending') as TenantEndpointStatus,
    probeResult: raw.probe_result ?? null,
    probedAt: raw.probed_at ?? null,
    retryAfter: raw.retry_after ?? null,
  }
}

function mapSummary(raw: any): TenantEndpointSummary {
  if (!raw || typeof raw !== 'object') return EMPTY_SUMMARY
  return {
    total: Number(raw.total ?? 0),
    live: Number(raw.live ?? 0),
    failed: Number(raw.failed ?? 0),
    pending: Number(raw.pending ?? 0),
    delisted: Number(raw.delisted ?? 0),
    lastProbeAt: raw.last_probe_at ?? null,
  }
}

export function useTenantEndpoints(accessToken: string | null): UseTenantEndpointsReturn {
  const [summary, setSummary] = useState<TenantEndpointSummary>(EMPTY_SUMMARY)
  const [endpoints, setEndpoints] = useState<TenantEndpoint[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async (): Promise<void> => {
    if (!accessToken) {
      setSummary(EMPTY_SUMMARY)
      setEndpoints([])
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const res = await gatewayFetchAuthed('/api/v1/tenant/endpoints', { token: accessToken })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(`HTTP_${res.status}`)
        return
      }
      const list = (body as { endpoints?: unknown }).endpoints
      setEndpoints(Array.isArray(list) ? list.map(mapEndpoint) : [])
      setSummary(mapSummary((body as { summary?: unknown }).summary))
    } catch {
      setError('NETWORK')
    } finally {
      setIsLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { summary, endpoints, isLoading, error, refetch }
}
