// components/studio/context/useMarketListing.ts — 上架市场（认领、探活、BYOK 预检）
'use client'

import { useCallback, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { validateListing, type AgentForm } from '../types'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import {
  buildListingPayload, claimPublishedAgent, hasDefaultModel, parseListingResponse, putAgentListing,
  type ListingWalletClient,
} from './listing-api'

export type { ListingWalletClient } from './listing-api'

export interface MarketListingArgs {
  form: AgentForm
  publishedAgentId: number | null
  publishedChain: SubscriptionChainKey | 'central' | null
  accessToken: string | null
  address?: `0x${string}`
  walletClient: ListingWalletClient | undefined
  publishChain: SubscriptionChainKey
  resetListingRef: MutableRefObject<() => void>
  clearListingResultRef: MutableRefObject<() => void>
}

export interface MarketListingApi {
  listingBusy: boolean
  listingError: string | null
  listingResult: { status: 'live' | 'failed' | 'platform'; retryAfter: string | null } | null
  listingKeyMissing: boolean
  listToMarket: (opts?: { skipKeyCheck?: boolean }) => Promise<void>
  dismissListingKeyWarning: () => void
}

export function useMarketListing({
  form, publishedAgentId, publishedChain, accessToken, address, walletClient, publishChain,
  resetListingRef, clearListingResultRef,
}: MarketListingArgs): MarketListingApi {
  const { t } = useTranslation()

  const [listingBusy, setListingBusy] = useState(false)
  const [listingError, setListingError] = useState<string | null>(null)
  const [listingResult, setListingResult] = useState<{ status: 'live' | 'failed' | 'platform'; retryAfter: string | null } | null>(null)
  /** 上架前缺少默认 LLM Key：由 publish 页弹二次确认。 */
  const [listingKeyMissing, setListingKeyMissing] = useState(false)

  /**
   * 上架到市场 —— **独立于发布的一次点击**。
   * 顺序：校验上架配置 → 默认 LLM Key 预检 → PUT /agent-listings
   *       → 403 NOT_CLAIMED 时先签名认领再重试一次。
   * 探活失败（422 PROBE_FAILED）返回 24h 冷却，不隐藏失败原因。
   */
  const listToMarket = useCallback(async (opts?: { skipKeyCheck?: boolean }) => {
    setListingError(null)
    setListingResult(null)
    setListingKeyMissing(false)
    const listingChain = publishedChain
    if (!listingChain) {
      setListingError(t('studioContext.listingNoAgent'))
      return
    }
    if (!publishedAgentId) {
      setListingError(t('studioContext.listingNoAgent'))
      return
    }
    const cfgErrors = validateListing(form)
    if (Object.keys(cfgErrors).length > 0) {
      setListingError(Object.values(cfgErrors)[0])
      return
    }
    if (!accessToken) {
      setListingError(t('studioContext.listingNeedAuth'))
      return
    }

    if (!opts?.skipKeyCheck) {
      const hasDefault = await hasDefaultModel({ accessToken, publishedAgentId, publishedChain })
      if (!hasDefault) {
        setListingKeyMissing(true)
        return
      }
    }

    const payload = buildListingPayload(form)
    const putListing = () => putAgentListing({
      chain: listingChain, agentId: publishedAgentId, accessToken, body: payload,
    })

    setListingBusy(true)
    try {
      let res = await putListing()
      let data = await res.json().catch(() => null) as any

      // 链上 Agent 首次上架前必须先认领；中心化 Agent 归属在平台库，无需认领。
      if (listingChain !== 'central' && res.status === 403 && data?.error === 'NOT_CLAIMED') {
        const claimed = await claimPublishedAgent({
          chain: publishChain, agentId: publishedAgentId, address, walletClient, t,
        })
        if (!claimed.ok) {
          setListingError(claimed.error)
          return
        }
        res = await putListing()
        data = await res.json().catch(() => null)
      }

      const outcome = parseListingResponse(res, data, t)
      if (outcome.kind === 'probe-failed') {
        setListingResult({ status: 'failed', retryAfter: outcome.retryAfter })
        return
      }
      if (outcome.kind === 'error') {
        setListingError(outcome.message)
        return
      }
      setListingResult({ status: outcome.status, retryAfter: null })
    } catch (e: any) {
      setListingError(e?.message || t('studioContext.listingFailed'))
    } finally {
      setListingBusy(false)
    }
  }, [form, publishedAgentId, publishedChain, accessToken, address, walletClient, publishChain, t])

  const dismissListingKeyWarning = useCallback(() => setListingKeyMissing(false), [])

  // resetDraft 与 publish() 的复位回调（Provider 通过 ref 回填，避免反向依赖）。
  resetListingRef.current = () => {
    setListingError(null)
    setListingResult(null)
    setListingKeyMissing(false)
  }
  clearListingResultRef.current = () => {
    setListingError(null)
    setListingResult(null)
  }

  return {
    listingBusy, listingError, listingResult, listingKeyMissing,
    listToMarket, dismissListingKeyWarning,
  }
}
