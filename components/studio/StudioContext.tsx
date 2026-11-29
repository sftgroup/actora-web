// components/studio/StudioContext.tsx — Shared state for Studio sub-routes
'use client'

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useAccount, useChainId, usePublicClient, useWalletClient } from 'wagmi'
import { useOnChainAgentRegistry as useAgentRegistry } from '@/components/agent/hooks/useAgentRegistry'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'
import {
  CHAIN_ID_BY_CHAIN,
  NATIVE_SYMBOL,
  publicChainFromChainId,
  DEFAULT_CHAIN_KEY,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'
import type { StudioDraftResult } from './draft'
import type { StudioCtx } from './context/types'
import { useStudioDraft } from './context/useStudioDraft'
import { usePayloadKeys } from './context/usePayloadKeys'
import { useSandboxBinding } from './context/useSandboxBinding'
import { useAgentPublish } from './context/useAgentPublish'
import { useMarketListing } from './context/useMarketListing'

const StudioCtxContext = createContext<StudioCtx | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const { isConnected, address } = useAccount()
  const walletChainId = useChainId()
  // 发布链 = 用户钱包当前所在的对外链。非对外链（未连接 / 其它链）
  // 时为 null —— 展示上退到默认链，但真正发布前会被 publish() 拦下要求切链。
  const publishChainKey = publicChainFromChainId(walletChainId)
  const publishChain: SubscriptionChainKey = publishChainKey ?? DEFAULT_CHAIN_KEY
  const publishCurrency = NATIVE_SYMBOL[publishChain]
  const { registerAgentWithMetadata, isConfirming } = useAgentRegistry(publishChain)
  // 中心化发布需要 Gateway JWT（注册用户 access_token）；lazy 触发，避免进页面就弹签名。
  const { accessToken, isLoading: authLoading, isAuthenticated: isGatewayAuth, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const registryChainId = CHAIN_ID_BY_CHAIN[publishChain]
  const publicClient = usePublicClient({ chainId: registryChainId })
  const { data: walletClient } = useWalletClient({ chainId: registryChainId })

  // 后续 hook 回填的复位回调：草稿 hook 先组合，但不反向依赖发布 / 上架。
  const resetPublishRef = useRef<() => void>(() => {})
  const resetKeysRef = useRef<() => void>(() => {})
  const resetListingRef = useRef<() => void>(() => {})
  const clearListingResultRef = useRef<() => void>(() => {})
  const applyDraftResultRef = useRef<((result: StudioDraftResult) => void) | null>(null)

  const draft = useStudioDraft({
    resetPublish: resetPublishRef,
    resetKeys: resetKeysRef,
    resetListing: resetListingRef,
    applyDraftResult: applyDraftResultRef,
  })
  const keys = usePayloadKeys({ resetKeys: resetKeysRef })
  const sandbox = useSandboxBinding({
    setForm: draft.setForm,
    setKeyWarning: keys.setKeyWarning,
    accessToken,
    authenticate,
    publishChain,
  })
  const publishApi = useAgentPublish({
    form: draft.form,
    setError: draft.setError,
    setPublishing: draft.setPublishing,
    claimedKeyRef: keys.claimedKeyRef,
    claimPayloadKey: keys.claimPayloadKey,
    bindSandbox: sandbox.bindSandbox,
    registerAgentWithMetadata,
    isConfirming,
    isConnected,
    address,
    isGatewayAuth,
    accessToken,
    authLoading,
    authenticate,
    publishChain,
    publishChainKey,
    publishCurrency,
    publicClient,
    clearListingResultRef,
    resetPublishRef,
    applyDraftResultRef,
  })
  const listing = useMarketListing({
    form: draft.form,
    publishedAgentId: publishApi.publishedAgentId,
    publishedChain: publishApi.publishedChain,
    accessToken,
    address,
    walletClient,
    publishChain,
    resetListingRef,
    clearListingResultRef,
  })

  // 草稿保存：恢复完成前不写，否则会用空表单覆盖掉已存的草稿。
  // （恢复表单与上次发布结果的 effect 在 useStudioDraft 内部，早于 sandbox 预填。）
  useEffect(() => {
    if (!draft.draftReady) return
    draft.persistDraft({
      txHash: publishApi.txHash,
      ipfsHash: publishApi.ipfsHash,
      publishedAgentId: publishApi.publishedAgentId,
      publishedChain: publishApi.publishedChain,
    })
  }, [draft.draftReady, draft.form, draft.persistDraft, publishApi.txHash, publishApi.ipfsHash, publishApi.publishedAgentId, publishApi.publishedChain])

  const value = useMemo<StudioCtx>(() => ({
    form: draft.form,
    setForm: draft.setForm,
    fieldErrors: draft.fieldErrors,
    setFieldErrors: draft.setFieldErrors,
    clearFieldError: draft.clearFieldError,
    publishing: draft.publishing,
    error: draft.error,
    keyWarning: keys.keyWarning,
    txHash: publishApi.txHash,
    ipfsHash: publishApi.ipfsHash,
    isConnected,
    isConfirming,
    publishChain,
    publishCurrency,
    publishedAgentId: publishApi.publishedAgentId,
    publishedChain: publishApi.publishedChain,
    listingBusy: listing.listingBusy,
    listingError: listing.listingError,
    listingResult: listing.listingResult,
    publish: publishApi.publish,
    listToMarket: listing.listToMarket,
    listingKeyMissing: listing.listingKeyMissing,
    dismissListingKeyWarning: listing.dismissListingKeyWarning,
    addSkill: draft.addSkill,
    updateSkill: draft.updateSkill,
    removeSkill: draft.removeSkill,
    draftReady: draft.draftReady,
    resetDraft: draft.resetDraft,
  }), [
    draft.form, draft.setForm, draft.fieldErrors, draft.setFieldErrors, draft.clearFieldError,
    draft.publishing, draft.error, draft.addSkill, draft.updateSkill, draft.removeSkill,
    draft.draftReady, draft.resetDraft,
    keys.keyWarning,
    publishApi.txHash, publishApi.ipfsHash, publishApi.publishedAgentId, publishApi.publishedChain,
    publishApi.publish,
    listing.listingBusy, listing.listingError, listing.listingResult, listing.listingKeyMissing,
    listing.listToMarket, listing.dismissListingKeyWarning,
    isConnected, isConfirming, publishChain, publishCurrency,
  ])

  return (
    <StudioCtxContext.Provider value={value}>
      {children}
    </StudioCtxContext.Provider>
  )
}

export function useStudio(): StudioCtx {
  const ctx = useContext(StudioCtxContext)
  if (!ctx) throw new Error('useStudio must be used inside <StudioProvider>')
  return ctx
}
