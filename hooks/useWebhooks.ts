// ---------------------------------------------------------------------------
// Actora — useWebhooks（065 / 070 Webhook 订阅）
// ---------------------------------------------------------------------------
//   GET    /api/v1/webhooks       订阅列表（不含 secret）
//   POST   /api/v1/webhooks       新建（secret 仅本次响应返回）
//   DELETE /api/v1/webhooks/:id   撤销（软删 active=false）
//
// 事件：receipt.created（默认）/ endpoint.down / endpoint.recovered
//       order.grant_failed（订单已付款但发放失败）/ x402.commit_failed /
//       x402.loop_detected（用户级异常，2026-11-16）
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetchAuthed } from '@/lib/gateway'

export type WebhookEventName =
  | 'receipt.created'
  | 'endpoint.down'
  | 'endpoint.recovered'
  | 'order.grant_failed'
  | 'x402.commit_failed'
  | 'x402.loop_detected'

export const WEBHOOK_EVENT_OPTIONS: WebhookEventName[] = [
  'receipt.created',
  'endpoint.down',
  'endpoint.recovered',
  'order.grant_failed',
  'x402.commit_failed',
  'x402.loop_detected',
]

interface WebhookEndpoint {
  id: string
  owner: string
  chain: string
  agentId: number | null
  url: string
  events: string[]
  active: boolean
  failureCount: number
  lastError: string
  lastSuccessAt: string | null
  createdAt: string
}

interface CreateWebhookInput {
  url: string
  events?: string[]
  chain?: string
  agentId?: number | null
}

export class WebhookError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code)
    this.name = 'WebhookError'
  }
}

function errorFromBody(body: unknown, status: number): WebhookError {
  const code = (body as { error?: unknown } | null)?.error
  return new WebhookError(typeof code === 'string' && code ? code : `HTTP_${status}`, status)
}

function mapEndpoint(raw: any): WebhookEndpoint {
  return {
    id: String(raw.id ?? ''),
    owner: String(raw.owner ?? ''),
    chain: String(raw.chain ?? '*'),
    agentId: raw.agentId === null || raw.agentId === undefined ? null : Number(raw.agentId),
    url: String(raw.url ?? ''),
    events: Array.isArray(raw.events) ? raw.events.map(String) : [],
    active: Boolean(raw.active),
    failureCount: Number(raw.failureCount ?? 0),
    lastError: String(raw.lastError ?? ''),
    lastSuccessAt: raw.lastSuccessAt ?? null,
    createdAt: String(raw.createdAt ?? ''),
  }
}

interface UseWebhooksReturn {
  endpoints: WebhookEndpoint[]
  isLoading: boolean
  isSubmitting: boolean
  error: string | null
  /** 新建成功后的一次性 secret（离开页面即丢弃）。 */
  newSecret: { id: string; secret: string } | null
  refetch: () => Promise<void>
  create: (input: CreateWebhookInput) => Promise<WebhookEndpoint>
  revoke: (id: string) => Promise<void>
  dismissSecret: () => void
  clearError: () => void
}

export function useWebhooks(accessToken: string | null): UseWebhooksReturn {
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newSecret, setNewSecret] = useState<{ id: string; secret: string } | null>(null)

  const refetch = useCallback(async (): Promise<void> => {
    if (!accessToken) {
      setEndpoints([])
      return
    }
    setIsLoading(true)
    try {
      const res = await gatewayFetchAuthed('/api/v1/webhooks', { token: accessToken })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      const list = (body as { endpoints?: unknown }).endpoints
      setEndpoints(Array.isArray(list) ? list.map(mapEndpoint) : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NETWORK')
    } finally {
      setIsLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    setError(null)
    void refetch()
  }, [refetch])

  const create = useCallback(
    async (input: CreateWebhookInput): Promise<WebhookEndpoint> => {
      setError(null)
      setNewSecret(null)
      if (!accessToken) {
        setError('UNAUTHORIZED')
        throw new WebhookError('UNAUTHORIZED', 401)
      }
      setIsSubmitting(true)
      try {
        const res = await gatewayFetchAuthed('/api/v1/webhooks', {
          method: 'POST',
          token: accessToken,
          body: {
            url: input.url.trim(),
            events: input.events,
            chain: input.chain,
            agentId: input.agentId ?? null,
          },
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(body, res.status)
        const endpoint = mapEndpoint((body as { endpoint?: unknown }).endpoint)
        const secret = (body as { secret?: unknown }).secret
        setEndpoints((prev) => [endpoint, ...prev.filter((e) => e.id !== endpoint.id)])
        if (typeof secret === 'string' && secret) setNewSecret({ id: endpoint.id, secret })
        return endpoint
      } catch (err) {
        const e = err instanceof WebhookError ? err : new WebhookError('NETWORK', 0)
        setError(e.code)
        throw e
      } finally {
        setIsSubmitting(false)
      }
    },
    [accessToken],
  )

  const revoke = useCallback(
    async (id: string): Promise<void> => {
      setError(null)
      if (!accessToken) {
        setError('UNAUTHORIZED')
        throw new WebhookError('UNAUTHORIZED', 401)
      }
      setIsSubmitting(true)
      try {
        const res = await gatewayFetchAuthed(`/api/v1/webhooks/${id}`, {
          method: 'DELETE',
          token: accessToken,
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(body, res.status)
        setEndpoints((prev) => prev.map((e) => (e.id === id ? { ...e, active: false } : e)))
      } catch (err) {
        const e = err instanceof WebhookError ? err : new WebhookError('NETWORK', 0)
        setError(e.code)
        throw e
      } finally {
        setIsSubmitting(false)
      }
    },
    [accessToken],
  )

  const dismissSecret = useCallback(() => setNewSecret(null), [])
  const clearError = useCallback(() => setError(null), [])

  return {
    endpoints,
    isLoading,
    isSubmitting,
    error,
    newSecret,
    refetch,
    create,
    revoke,
    dismissSecret,
    clearError,
  }
}
