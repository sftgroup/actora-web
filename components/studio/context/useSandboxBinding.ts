// components/studio/context/useSandboxBinding.ts — 沙盒资料预填与发布回写
'use client'

import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { gatewayFetchAuthed } from '@/lib/gateway'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import type { AgentForm } from '../types'

export interface SandboxBindingApi {
  sandboxBindingRef: MutableRefObject<number | null>
  bindSandbox: (agentId: number) => Promise<void>
}

export function useSandboxBinding({
  setForm,
  setKeyWarning,
  accessToken,
  authenticate,
  publishChain,
}: {
  setForm: Dispatch<SetStateAction<AgentForm>>
  setKeyWarning: (warning: string | null) => void
  accessToken: string | null
  authenticate: (force?: boolean) => Promise<string | null>
  publishChain: SubscriptionChainKey
}): SandboxBindingApi {
  const { t } = useTranslation()

  // 沙盒上线：/studio/...?fromSandbox=-12 会预填沙盒资料；发布成功后把链上
  // agentId 回写沙盒（POST /sandbox/agents/:id/publish），沙盒退出但日志保留。
  const sandboxBindingRef = useRef<number | null>(null)
  const sandboxPrefilledRef = useRef(false)

  useEffect(() => {
    if (sandboxPrefilledRef.current || typeof window === 'undefined') return
    const raw = new URLSearchParams(window.location.search).get('fromSandbox')
    const sandboxId = Number(raw)
    if (!Number.isInteger(sandboxId) || sandboxId >= 0) return

    sandboxBindingRef.current = sandboxId
    void (async () => {
      try {
        const token = accessToken ?? (await authenticate())
        if (!token) return
        sandboxPrefilledRef.current = true
        const res = await gatewayFetchAuthed('/api/v1/sandbox/agents', { token })
        const data = (await res.json().catch(() => null)) as { agents?: Array<Record<string, unknown>> } | null
        const agent = data?.agents?.find((a) => a.id === sandboxId)
        if (!agent) return
        setForm((prev) => ({
          ...prev,
          name: typeof agent.name === 'string' ? agent.name : prev.name,
          description: typeof agent.description === 'string' ? agent.description : prev.description,
          category: typeof agent.category === 'string' && agent.category ? agent.category : prev.category,
          tags: Array.isArray(agent.tags) ? (agent.tags as string[]) : prev.tags,
          ...(Number.isInteger(agent.priceUsdCents) && (agent.priceUsdCents as number) > 0
            ? { pricingType: 'per-use' as const, price: ((agent.priceUsdCents as number) / 100).toFixed(2) }
            : {}),
          listing: {
            ...prev.listing,
            endpoint:
              typeof agent.endpoint === 'string' && agent.endpoint ? agent.endpoint : prev.listing.endpoint,
            protocol: 'mcp',
          },
        }))
      } catch (err) {
        console.warn('[Studio] sandbox prefill failed:', err)
      }
    })()
  }, [accessToken, authenticate])

  /** 沙盒上线：把本次发布的链上 agentId 回写到发起发布的沙盒行。 */
  const bindSandbox = useCallback(async (agentId: number): Promise<void> => {
    const sandboxId = sandboxBindingRef.current
    if (sandboxId === null) return
    sandboxBindingRef.current = null
    try {
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${sandboxId}/publish`, {
        method: 'POST',
        token: accessToken ?? undefined,
        body: { chain: publishChain, agentId },
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        setKeyWarning(t('studioContext.sandboxBindFailed', { error: data?.error ?? res.status }))
      }
    } catch (err) {
      setKeyWarning(t('studioContext.sandboxBindFailed', { error: (err as Error).message }))
    }
  }, [accessToken, publishChain, t, setKeyWarning])

  return { sandboxBindingRef, bindSandbox }
}
