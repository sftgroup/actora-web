// ---------------------------------------------------------------------------
// Actora — useAgentListing
// ---------------------------------------------------------------------------
// P2.6：Agent 上架（PUT / DELETE / GET / probe）
//   GET    /api/v1/agent-listings/:chain/:agentId          公开读取
//   PUT    /api/v1/agent-listings/:chain/:agentId          需登录态（Bearer JWT）
//   DELETE /api/v1/agent-listings/:chain/:agentId          下架
//   POST   /api/v1/agent-listings/:chain/:agentId/probe    手动重探
//
// 后端错误码原样保留，页面按错误码映射 i18n：
//   401 UNAUTHORIZED / 403 NOT_CLAIMED|NO_WALLET|NOT_OWNER /
//   409 WALLET_NOT_BOUND / 422 PROBE_FAILED / 429 RETRY_TOO_SOON
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetch, gatewayFetchAuthed } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import { parseClaimAgentId } from './useAgentClaim'

export type ListingProtocol = 'a2a' | 'mcp'
export type ListingVisibility = 'public' | 'unlisted'
export type ListingPricingType = 'subscription' | 'per_call' | 'free'
/** 可上架的链：三条链上市场 + central（平台库里的中心化 Agent，负 ID）。 */
export type ListingChain = SubscriptionChainKey | 'central'

/** 链上 ID 为正整数；中心化 Agent 的 ID 是 `agents` 负号序列。 */
function parseListingAgentId(chain: ListingChain, input: string | number | bigint | null | undefined): number | null {
  if (chain !== 'central') return parseClaimAgentId(input)
  const raw = String(input ?? '').trim()
  if (!/^-\d+$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) && n < 0 ? n : null
}

export interface AgentListing {
  chain: string
  agent_id: number
  endpoint: string
  protocol: ListingProtocol
  tags: string[]
  pricing_type: ListingPricingType | null
  /** 按次单价（美元美分，权威值）；null = 不开放按次调用。 */
  price_usd_cents: number | null
  /** 历史字段（082 起不参与计费），保留兼容旧响应。 */
  price_wei: string | null
  /** 开发者自备法币收款链接（平台只展示跳转，不代收） */
  payment_link_url: string | null
  /** 是否已配置支付回调密钥；密钥本身永不回传。 */
  payment_webhook_configured: boolean
  visibility: ListingVisibility
  status: 'live' | 'failed' | 'delisted' | 'platform'
  probe_result: unknown
  probed_at: string | null
  retry_after: string | null
  created_at: string
  updated_at: string
}

export interface AgentListingInput {
  endpoint: string
  protocol: ListingProtocol
  tags: string[]
  visibility: ListingVisibility
  pricingType: ListingPricingType | ''
  /** 按次单价（美元美分）；按次必须有值。 */
  priceUsdCents: number | null
  paymentLinkUrl: string
  /** 支付回调密钥；留空 = 保持原值（后端不修改）。 */
  paymentWebhookSecret?: string
}

export class AgentListingError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly retryAfter: string | null = null,
    public readonly probe: unknown = null,
  ) {
    super(code)
    this.name = 'AgentListingError'
  }
}

function errorFromBody(body: unknown, status: number): AgentListingError {
  const b = (body ?? {}) as { error?: unknown; retryAfter?: unknown; probe?: unknown }
  const code = typeof b.error === 'string' && b.error ? b.error : `HTTP_${status}`
  const retryAfter = typeof b.retryAfter === 'string' ? b.retryAfter : null
  return new AgentListingError(code, status, retryAfter, b.probe ?? null)
}

export interface UseAgentListingReturn {
  agentId: number | null
  listing: AgentListing | null
  isLoading: boolean
  isSubmitting: boolean
  isProbing: boolean
  error: string | null
  retryAfter: string | null
  probeResult: unknown
  refetch: () => Promise<AgentListing | null>
  submit: (input: AgentListingInput) => Promise<AgentListing>
  savePricing: (input: { pricingType: ListingPricingType | ''; priceUsdCents: number | null }) => Promise<AgentListing>
  delist: () => Promise<void>
  probe: (force?: boolean) => Promise<AgentListing>
  clearError: () => void
}

export function useAgentListing(
  chain: ListingChain,
  agentIdInput: string | number | bigint | null | undefined,
  accessToken: string | null,
): UseAgentListingReturn {
  const agentId = parseListingAgentId(chain, agentIdInput)

  const [listing, setListing] = useState<AgentListing | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isProbing, setIsProbing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retryAfter, setRetryAfter] = useState<string | null>(null)
  const [probeResult, setProbeResult] = useState<unknown>(null)

  const refetch = useCallback(async (): Promise<AgentListing | null> => {
    if (agentId === null) {
      setListing(null)
      return null
    }
    setIsLoading(true)
    try {
      const res = await gatewayFetch(`/api/v1/agent-listings/${chain}/${agentId}`)
      if (res.status === 404) {
        setListing(null)
        return null
      }
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const parsed = body as AgentListing
      setListing(parsed)
      setRetryAfter(parsed.retry_after ?? null)
      return parsed
    } catch (err) {
      const code = err instanceof Error ? err.message : 'NETWORK'
      setError(code)
      setListing(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [chain, agentId])

  useEffect(() => {
    setError(null)
    setRetryAfter(null)
    void refetch()
  }, [refetch])

  const requireAuth = useCallback(() => {
    if (!accessToken) throw new AgentListingError('UNAUTHORIZED', 401)
  }, [accessToken])

  const submit = useCallback(async (input: AgentListingInput): Promise<AgentListing> => {
    setError(null)
    setRetryAfter(null)
    setProbeResult(null)
    if (agentId === null) {
      setError('INVALID_AGENT_ID')
      throw new AgentListingError('INVALID_AGENT_ID', 400)
    }
    try {
      requireAuth()
    } catch (err) {
      setError((err as Error).message)
      throw err
    }

    setIsSubmitting(true)
    try {
      const res = await gatewayFetchAuthed(`/api/v1/agent-listings/${chain}/${agentId}`, {
        method: 'PUT',
        token: accessToken,
        body: {
          endpoint: input.endpoint,
          protocol: input.protocol,
          tags: input.tags,
          visibility: input.visibility,
          pricingType: input.pricingType || null,
          priceUsdCents: input.priceUsdCents ?? null,
          paymentLinkUrl: input.paymentLinkUrl.trim() || null,
          // 未填 → 不传字段（后端保持原值）；填了 → 覆盖为新密钥。
          ...(input.paymentWebhookSecret?.trim()
            ? { paymentWebhookSecret: input.paymentWebhookSecret.trim() }
            : {}),
        },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const saved = ((body as { listing?: AgentListing }).listing ?? body) as AgentListing
      setListing(saved)
      setRetryAfter(saved.retry_after ?? null)
      setProbeResult(saved.probe_result ?? null)
      return saved
    } catch (err) {
      const e = err instanceof AgentListingError ? err : new AgentListingError('NETWORK', 0)
      setError(e.code)
      setRetryAfter(e.retryAfter)
      setProbeResult(e.probe)
      throw e
    } finally {
      setIsSubmitting(false)
    }
  }, [agentId, chain, accessToken, requireAuth])

  /**
   * 只改定价意图（不动端点、不触发探活）。按次价（美元美分）是网关 402 的
   * 实际报价来源，因此后端要求 `per_call` 必须带 > 0 的 priceUsdCents。
   */
  const savePricing = useCallback(
    async (input: { pricingType: ListingPricingType | ''; priceUsdCents: number | null }): Promise<AgentListing> => {
      setError(null)
      setRetryAfter(null)
      if (agentId === null) {
        setError('INVALID_AGENT_ID')
        throw new AgentListingError('INVALID_AGENT_ID', 400)
      }
      try {
        requireAuth()
      } catch (err) {
        setError((err as Error).message)
        throw err
      }

      setIsSubmitting(true)
      try {
        const res = await gatewayFetchAuthed(`/api/v1/agent-listings/${chain}/${agentId}/pricing`, {
          method: 'PUT',
          token: accessToken,
          body: {
            pricingType: input.pricingType || null,
            priceUsdCents: input.priceUsdCents ?? null,
          },
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(body, res.status)
        const saved = ((body as { listing?: AgentListing }).listing ?? body) as AgentListing
        setListing(saved)
        setRetryAfter(saved.retry_after ?? null)
        return saved
      } catch (err) {
        const e = err instanceof AgentListingError ? err : new AgentListingError('NETWORK', 0)
        setError(e.code)
        setRetryAfter(e.retryAfter)
        throw e
      } finally {
        setIsSubmitting(false)
      }
    },
    [agentId, chain, accessToken, requireAuth],
  )

  const delist = useCallback(async (): Promise<void> => {
    setError(null)
    if (agentId === null) {
      setError('INVALID_AGENT_ID')
      throw new AgentListingError('INVALID_AGENT_ID', 400)
    }
    try {
      requireAuth()
    } catch (err) {
      setError((err as Error).message)
      throw err
    }

    setIsSubmitting(true)
    try {
      const res = await gatewayFetchAuthed(`/api/v1/agent-listings/${chain}/${agentId}`, {
        method: 'DELETE',
        token: accessToken,
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      setListing((prev) => (prev ? { ...prev, status: 'delisted' } : prev))
      setRetryAfter(null)
    } catch (err) {
      const e = err instanceof AgentListingError ? err : new AgentListingError('NETWORK', 0)
      setError(e.code)
      setRetryAfter(e.retryAfter)
      throw e
    } finally {
      setIsSubmitting(false)
    }
  }, [agentId, chain, accessToken, requireAuth])

  const probe = useCallback(async (force = false): Promise<AgentListing> => {
    setError(null)
    if (agentId === null) {
      setError('INVALID_AGENT_ID')
      throw new AgentListingError('INVALID_AGENT_ID', 400)
    }
    try {
      requireAuth()
    } catch (err) {
      setError((err as Error).message)
      throw err
    }

    setIsProbing(true)
    try {
      const query = force ? '?force=true' : ''
      const res = await gatewayFetchAuthed(
        `/api/v1/agent-listings/${chain}/${agentId}/probe${query}`,
        { method: 'POST', token: accessToken },
      )
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const saved = ((body as { listing?: AgentListing }).listing ?? body) as AgentListing
      setListing(saved)
      setRetryAfter(saved.retry_after ?? null)
      setProbeResult(saved.probe_result ?? null)
      return saved
    } catch (err) {
      const e = err instanceof AgentListingError ? err : new AgentListingError('NETWORK', 0)
      setError(e.code)
      setRetryAfter(e.retryAfter)
      setProbeResult(e.probe)
      throw e
    } finally {
      setIsProbing(false)
    }
  }, [agentId, chain, accessToken, requireAuth])

  const clearError = useCallback(() => {
    setError(null)
    setRetryAfter(null)
  }, [])

  return {
    agentId,
    listing,
    isLoading,
    isSubmitting,
    isProbing,
    error,
    retryAfter,
    probeResult,
    refetch,
    submit,
    savePricing,
    delist,
    probe,
    clearError,
  }
}
