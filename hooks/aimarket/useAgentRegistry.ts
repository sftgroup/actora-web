// hooks/aimarket/useAgentRegistry.ts
// v4 — Gateway API-backed agent registry with server-side pagination
'use client'

import { useQuery } from '@tanstack/react-query'
import { GATEWAY_URL } from '@/lib/gateway'

export interface AgentPlan {
  planId: number
  price: string
  period: string
  payToken: string
  isActive: boolean
  trialDays: number
  creator: string
}

export interface AgentInfo {
  id: number
  chain: string
  owner: string
  name: string
  description: string
  tags: string[]
  category?: string
  capabilities: string[]
  synced_at?: string
  created_at?: string
  updated_at?: string
  token_uri?: string
  metadata_json?: Record<string, unknown>
  source?: 'chain' | 'central'
  subscriptionPlans?: AgentPlan[]
  // compatibility
  metadata?: { name: string; description: string; tags: string[]; category?: string; capabilities: string[]; pricing?: { type: string; amount: string; currency?: string } }
  isLoaded: boolean
  hasError: boolean
  status: 'success' | 'no-metadata' | 'metadata-failed' | 'error'
  hasSubscriptionPlans: boolean
}

export interface UseAgentRegistryReturn {
  agents: AgentInfo[]
  isLoading: boolean
  isError: boolean
  error: Error | null
  totalAgents: number
  loadedCount: number
  errorCount: number
  refetch: () => void
  fetchMore: (count: number) => Promise<void>
}

function mapAgent(row: any): AgentInfo {
  const plans: AgentPlan[] = Array.isArray(row.subscriptionPlans) ? row.subscriptionPlans : []
  return {
    id: row.id,
    chain: row.chain || 'oxachain',
    owner: row.owner,
    name: row.name,
    description: row.description,
    tags: row.tags || [],
    category: row.category || undefined,
    capabilities: row.capabilities || [],
    synced_at: row.synced_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    token_uri: row.token_uri,
    metadata_json: row.metadata_json,
    source: row.source === 'central' ? 'central' : 'chain',
    subscriptionPlans: plans,
    metadata: {
      name: row.name,
      description: row.description,
      tags: row.tags || [],
      category: row.category || undefined,
      capabilities: row.capabilities || [],
    },
    isLoaded: true,
    hasError: false,
    status: 'success',
    hasSubscriptionPlans: plans.length > 0,
  }
}

// Backend caps pageSize at 100; batch sizes above that require paging through.
const MAX_PAGE_SIZE = 100

/**
 * 市场 Agent 列表。
 * `chain` 为 '' 时表示全部链；`excludeChain` 用于把内部链（OxaChain）挡在对外列表外
 * —— 索引器仍同步该链，但生产市场不展示它。
 */
export function useAgentRegistry(batchSize: number = 12, page: number = 1, chain: string = '', excludeChain: string = ''): UseAgentRegistryReturn {
  // Legacy callers pass a large batchSize (e.g. 200) to load as many agents as
  // possible; the marketplace passes (pageSize, page) for server-side paging.
  const loadAll = batchSize > MAX_PAGE_SIZE

  const { data, isLoading, isError, error, refetch: refetchQuery } = useQuery({
    queryKey: ['agents', 'gateway', page, batchSize, chain, excludeChain],
    queryFn: async () => {
      const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(batchSize)))
      const collected: any[] = []
      let total = 0
      let currentPage = loadAll ? 1 : Math.max(1, Math.floor(page))

      for (;;) {
        const params = new URLSearchParams({ page: String(currentPage), pageSize: String(pageSize) })
        if (chain) params.set('chain', chain)
        if (excludeChain) params.set('excludeChain', excludeChain)
        const res = await fetch(`${GATEWAY_URL}/api/v1/agents?${params.toString()}`)
        if (!res.ok) throw new Error(`Gateway returned ${res.status}`)
        const json = await res.json()
        const rows: any[] = json.agents || []
        total = Number(json.total || 0)
        collected.push(...rows)
        if (!loadAll) break
        if (rows.length < pageSize || collected.length >= batchSize) break
        currentPage += 1
      }

      return { agents: collected.map(mapAgent), total }
    },
    staleTime: 60_000,
    retry: 2,
  })

  const agents = data?.agents || []
  const totalAgents = data?.total || 0

  const handleFetchMore = async (_count: number) => {
    // Server-side pagination is handled via the page/pageSize params.
  }

  return {
    agents,
    isLoading,
    isError,
    error: error as Error | null,
    totalAgents,
    loadedCount: agents.filter(a => a.isLoaded).length,
    errorCount: agents.filter(a => a.hasError).length,
    refetch: () => refetchQuery(),
    fetchMore: handleFetchMore,
  }
}

// ── useAgentDetail ──────────────────────────────────────────────────────────

export function useAgentDetail(agentId: number, chain: string = '') {
  return useQuery({
    queryKey: ['agent', 'gateway', 'detail', agentId, chain],
    queryFn: async () => {
      if (agentId === 0) return null
      const params = chain ? `?chain=${encodeURIComponent(chain)}` : ''
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/${agentId}${params}`)
      if (!res.ok) {
        if (res.status === 404) return null
        throw new Error(`Gateway returned ${res.status}`)
      }
      const row = await res.json()
      return mapAgent(row)
    },
    enabled: agentId !== 0,
    staleTime: 60_000,
    retry: 1,
  })
}
