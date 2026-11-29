// hooks/aimarket/useAgentRegistry.ts
// v4 — Gateway API-backed agent registry with server-side pagination
'use client'

import { useQuery } from '@tanstack/react-query'
import { GATEWAY_URL } from '@/lib/gateway'

interface AgentPlan {
  planId: number
  price: string
  period: string
  payToken: string
  isActive: boolean
  trialDays: number
  creator: string
}

export interface AgentSpecInfo {
  specVersion: string
  name: string
  description: string
  category: string
  tags: string[]
  capabilities: string[]
  skills: unknown[]
  card: Record<string, unknown>
  /** derived = 链上派生；declared = 开发者显式声明（派生刷新不会覆盖）。 */
  origin: 'derived' | 'declared'
  updatedAt: string | null
}

export interface AgentEndpointInfo {
  id: number
  kind: string
  url: string
  protocolVersion: string
  isPrimary: boolean
  status: 'pending' | 'live' | 'failed' | 'delisted'
  probeResult: unknown
  probedAt: string | null
  retryAfter: string | null
}

/** 声誉三态：描述「掌握了多少可信观测」，不是好坏。 */
export interface AgentReputationBucket {
  state: 'verified' | 'limited' | 'unobserved'
  observationCount: number
  receiptCount: number
  okCount: number
  errorCount: number
  settlementCount: number
  feedbackCount: number
  /** 无回执时为 null（不是 0）。 */
  successRate: number | null
  avgLatencyMs: number | null
  lastActivityAt: string | null
  computedAt: string | null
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
  /** 沙盒（D1）：未上链、只在工作台里的 Agent，不参与主目录搜索与排名。 */
  source?: 'chain' | 'central' | 'sandbox'
  subscriptionPlans?: AgentPlan[]
  /** 064：AgentSpec 快照（单一描述源）。 */
  spec?: AgentSpecInfo | null
  /** 064：可调用端点（含探活状态）。 */
  endpoints?: AgentEndpointInfo[]
  /** 066：声誉三态。 */
  reputation?: AgentReputationBucket | null
  /** 游客（无 token）是否可调用：取决于开发者是否配置了 active LLM Key。 */
  guest_call_available?: boolean
  // compatibility
  metadata?: { name: string; description: string; tags: string[]; category?: string; capabilities: string[]; pricing?: { type: string; amount: string; currency?: string; usdCents?: number } }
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

// ── 064 / 066：详情响应里的 spec / endpoints / reputation 映射 ────────────────
// 旧网关没有这三个字段（或返回 null）时保持 null / []，页面据此显示空态。

export function mapSpec(raw: any): AgentSpecInfo | null {
  if (!raw || typeof raw !== 'object') return null
  return {
    specVersion: String(raw.specVersion ?? '1.0'),
    name: String(raw.name ?? ''),
    description: String(raw.description ?? ''),
    category: String(raw.category ?? 'other'),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    capabilities: Array.isArray(raw.capabilities) ? raw.capabilities.map(String) : [],
    skills: Array.isArray(raw.skills) ? raw.skills : [],
    card: raw.card && typeof raw.card === 'object' ? raw.card : {},
    origin: raw.origin === 'declared' ? 'declared' : 'derived',
    updatedAt: raw.updatedAt ?? null,
  }
}

export function mapEndpoint(raw: any): AgentEndpointInfo {
  const status = String(raw.status ?? 'pending')
  return {
    id: Number(raw.id ?? 0),
    kind: String(raw.kind ?? 'a2a'),
    url: String(raw.url ?? ''),
    protocolVersion: String(raw.protocolVersion ?? ''),
    isPrimary: Boolean(raw.isPrimary),
    status: (['pending', 'live', 'failed', 'delisted'] as const).includes(status as any)
      ? (status as AgentEndpointInfo['status'])
      : 'pending',
    probeResult: raw.probeResult ?? null,
    probedAt: raw.probedAt ?? null,
    retryAfter: raw.retryAfter ?? null,
  }
}

export function mapReputationBucket(raw: any): AgentReputationBucket | null {
  if (!raw || typeof raw !== 'object') return null
  const state = raw.state === 'verified' || raw.state === 'limited' ? raw.state : 'unobserved'
  return {
    state,
    observationCount: Number(raw.observationCount ?? 0),
    receiptCount: Number(raw.receiptCount ?? 0),
    okCount: Number(raw.okCount ?? 0),
    errorCount: Number(raw.errorCount ?? 0),
    settlementCount: Number(raw.settlementCount ?? 0),
    feedbackCount: Number(raw.feedbackCount ?? 0),
    successRate: raw.successRate === null || raw.successRate === undefined ? null : Number(raw.successRate),
    avgLatencyMs: raw.avgLatencyMs === null || raw.avgLatencyMs === undefined ? null : Number(raw.avgLatencyMs),
    lastActivityAt: raw.lastActivityAt ?? null,
    computedAt: raw.computedAt ?? null,
  }
}

export function mapAgent(row: any): AgentInfo {
  const plans: AgentPlan[] = Array.isArray(row.subscriptionPlans) ? row.subscriptionPlans : []
  // 价格语义（088 / 082）：来自上架记录（pricing_type / price_usd_cents）。没有上架
  // 记录时保持 undefined —— 卡片不得凭空写「按次 / Free」，前者是默认值、后者把
  // 「未定价」说成免费。按次价的权威值是美元美分（结算固定 USDC）。
  const pricingType = row.pricing_type ?? null
  const priceUsdCents = typeof row.price_usd_cents === 'number' && row.price_usd_cents > 0
    ? Number(row.price_usd_cents)
    : null
  return {
    id: row.id,
    chain: row.chain || 'bsc',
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
    source: row.source === 'central' ? 'central' : row.source === 'sandbox' ? 'sandbox' : 'chain',
    subscriptionPlans: plans,
    spec: mapSpec(row.spec),
    endpoints: Array.isArray(row.endpoints) ? row.endpoints.map(mapEndpoint) : [],
    reputation: mapReputationBucket(row.reputation),
    guest_call_available: typeof row.guest_call_available === 'boolean' ? row.guest_call_available : undefined,
    metadata: {
      name: row.name,
      description: row.description,
      tags: row.tags || [],
      category: row.category || undefined,
      capabilities: row.capabilities || [],
      pricing: pricingType || priceUsdCents !== null
        ? {
            type: String(pricingType ?? 'per_call'),
            amount: '',
            ...(priceUsdCents !== null ? { usdCents: priceUsdCents, currency: 'USDC' } : {}),
          }
        : undefined,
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
 * `chain` 为 '' 时表示全部链；`sort='reputation'` 时按成功率×置信度加权排序。
 */
export function useAgentRegistry(
  batchSize: number = 12,
  page: number = 1,
  chain: string = '',
  sort: '' | 'reputation' = '',
): UseAgentRegistryReturn {
  // Legacy callers pass a large batchSize (e.g. 200) to load as many agents as
  // possible; the marketplace passes (pageSize, page) for server-side paging.
  const loadAll = batchSize > MAX_PAGE_SIZE

  const { data, isLoading, isError, error, refetch: refetchQuery } = useQuery({
    queryKey: ['agents', 'gateway', page, batchSize, chain, sort],
    queryFn: async () => {
      const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(batchSize)))
      const collected: any[] = []
      let total = 0
      let currentPage = loadAll ? 1 : Math.max(1, Math.floor(page))

      for (;;) {
        const params = new URLSearchParams({ page: String(currentPage), pageSize: String(pageSize) })
        if (chain) params.set('chain', chain)
        if (sort) params.set('sort', sort)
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

// ── Sandbox 分区（D1） ──────────────────────────────────────────────────────

/**
 * 未上链的沙盒 Agent（只读）。
 *
 * 与主目录分离：`?source=sandbox` 是独立可见性分支，沙盒不参与搜索、排序与
 * 排名。调用方不要把返回数组交给 `useAgentSearch`，否则搜索框会命中沙盒。
 */
export function useSandboxRegistry(limit: number = 6) {
  return useQuery({
    queryKey: ['agents', 'gateway', 'sandbox', limit],
    queryFn: async () => {
      const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limit)))
      const params = new URLSearchParams({ source: 'sandbox', page: '1', pageSize: String(pageSize) })
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents?${params.toString()}`)
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`)
      const json = await res.json()
      const rows: any[] = json.agents || []
      return { agents: rows.map(mapAgent), total: Number(json.total || 0) }
    },
    staleTime: 60_000,
    retry: 1,
  })
}

// ── useAgentDetail ──────────────────────────────────────────────────────────

export function useAgentDetail(
  agentId: number,
  chain: string = '',
  opts: { withGuestCall?: boolean } = {},
) {
  return useQuery({
    queryKey: ['agent', 'gateway', 'detail', agentId, chain, opts.withGuestCall === true],
    queryFn: async () => {
      if (agentId === 0) return null
      const params = new URLSearchParams()
      if (chain) params.set('chain', chain)
      // 仅市场详情页需要游客可调用状态；聊天等页面不额外查询 BYOK。
      if (opts.withGuestCall) params.set('with_guest_call', '1')
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/${agentId}?${params.toString()}`)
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
