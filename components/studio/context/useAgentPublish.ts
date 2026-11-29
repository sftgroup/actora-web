// components/studio/context/useAgentPublish.ts — 链上 / 中心化发布编排
'use client'

import { useCallback, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { PublicClient } from 'viem'
import { PUBLIC_CHAINS, type SubscriptionChainKey } from '@/lib/contract-addresses'
import type { AgentForm } from '../types'
import type { StudioDraftResult } from '../draft'
import { downloadLocalPrivateKey } from './usePayloadKeys'
import type { PayloadKeyMaterial } from './types'
import { requestCentralPublish } from './publish-central'
import { readRegisteredAgentIdFromReceipt } from './publish-receipt'
import { buildAgentPayloads, buildMetadataPairs, encryptAgentPayload, uploadEncryptedPayload } from './publish-chain'

// 链上发布不再固定走某条链：**发布链 = 用户钱包当前所在的对外市场链**
// （PUBLIC_CHAINS = BSC / Ethereum / Base）。计价币随发布链取该链原生币，且链上 agentPayload
// 与上传 IPFS 的 metadata 必须取同一个值，否则同一次发布会产生两份互相矛盾的计价声明。
const SUPPORTED_CHAINS_LABEL = PUBLIC_CHAINS.join(' / ')

export interface AgentPublishArgs {
  form: AgentForm
  setError: (error: string | null) => void
  setPublishing: (publishing: boolean) => void
  claimedKeyRef: MutableRefObject<PayloadKeyMaterial | null>
  claimPayloadKey: (token: string) => Promise<PayloadKeyMaterial>
  bindSandbox: (agentId: number) => Promise<void>
  registerAgentWithMetadata: (tokenURI: string, metadata: Array<{ key: string; value: string }>) => Promise<`0x${string}` | undefined>
  isConfirming: boolean
  isConnected: boolean
  address?: `0x${string}`
  isGatewayAuth: boolean
  accessToken: string | null
  authLoading: boolean
  authenticate: (force?: boolean) => Promise<string | null>
  publishChain: SubscriptionChainKey
  publishChainKey: SubscriptionChainKey | null
  publishCurrency: string
  publicClient: PublicClient | undefined
  clearListingResultRef: MutableRefObject<() => void>
  resetPublishRef: MutableRefObject<() => void>
  /** 回填给草稿 hook：恢复 sessionStorage 时应用上次发布结果。 */
  applyDraftResultRef: MutableRefObject<((result: StudioDraftResult) => void) | null>
}

export interface AgentPublishApi {
  txHash: string | null
  ipfsHash: string | null
  publishedAgentId: number | null
  publishedChain: SubscriptionChainKey | 'central' | null
  isConfirming: boolean
  publish: () => Promise<void>
  publishCentral: () => Promise<{ agentId: number }>
  applyDraftResult: (result: StudioDraftResult) => void
}

export function useAgentPublish({
  form, setError, setPublishing, claimedKeyRef, claimPayloadKey, bindSandbox,
  registerAgentWithMetadata, isConfirming, isConnected, address, isGatewayAuth,
  accessToken, authLoading, authenticate, publishChain, publishChainKey, publishCurrency,
  publicClient, clearListingResultRef, resetPublishRef, applyDraftResultRef,
}: AgentPublishArgs): AgentPublishApi {
  const { t } = useTranslation()

  const [txHash, setTxHash] = useState<string | null>(null)
  const [ipfsHash, setIpfsHash] = useState<string | null>(null)
  // 上架与发布解耦：发布只产出 agentId，上架是发布成功后单独的一次动作。
  const [publishedAgentId, setPublishedAgentId] = useState<number | null>(null)
  const [publishedChain, setPublishedChain] = useState<SubscriptionChainKey | 'central' | null>(null)

  const readRegisteredAgentId = useCallback(
    (hash: `0x${string}`) => readRegisteredAgentIdFromReceipt(publicClient, publishChain, hash),
    [publicClient, publishChain],
  )

  // ── 中心化发布：POST /api/v1/agents/central（owner = JWT 钱包），并建默认周期计划 ──
  const publishCentral = useCallback(async (): Promise<{ agentId: number }> => {
    if (!isConnected || !address) throw new Error(t('studioContext.walletNotConnected'))
    if (!isGatewayAuth || !accessToken) {
      setError(t('studioContext.gatewayAuthRequired'))
      throw new Error(t('studioContext.gatewayAuthRequired'))
    }
    return requestCentralPublish({ form, accessToken, t })
  }, [isConnected, address, isGatewayAuth, accessToken, form, t, setError])

  const publish = useCallback(async () => {
    console.log('[Studio] publish() called, isConnected:', isConnected, 'form.name:', form.name, 'method:', form.publishMethod)
    setPublishing(true); setError(null)
    // 新一次发布：清空上一次的 agentId / 上架结果，避免「上架」指向旧 Agent。
    setPublishedAgentId(null)
    setPublishedChain(null)
    clearListingResultRef.current()
    try {
      // 仅中心化：不发布在链上，直接走 Gateway 注册 + 默认周期计划。
      if (form.publishMethod === 'central') {
        if (!isGatewayAuth && !authLoading) {
          // 触发钱包签名以获取 access_token，然后再发布。
          await authenticate()
          throw new Error(t('studioContext.signCompleteRepublish'))
        }
        const { agentId } = await publishCentral()
        setTxHash(`central-${agentId}`)
        setIpfsHash(null)
        // 中心化 Agent 同样可以上架：chain='central' + 负 ID，归属以平台库为准。
        setPublishedChain('central')
        setPublishedAgentId(agentId)
        return
      }

      // 链上发布必须落在对外市场链（BSC / Ethereum / Base）上。钱包不在这些链上时
      // 先要求切换，避免把交易发到没有对应合约地址的链上。
      if (!publishChainKey) {
        throw new Error(t('studioContext.unsupportedChain', { chains: SUPPORTED_CHAINS_LABEL }))
      }
      setPublishedChain(publishChain)

      // 链上发布会向网关申领一把托管 payload 密钥（每 Agent 一把），因此需要网关
      // 身份；未登录则先触发一次钱包签名，再让用户重新发布。
      if (!isGatewayAuth || !accessToken) {
        if (!authLoading) {
          await authenticate()
          throw new Error(t('studioContext.signCompleteRepublish'))
        }
        throw new Error(t('studioContext.gatewayAuthRequired'))
      }

      const tagList = form.tags
      console.log('[Studio] tagList:', tagList, 'skills:', form.skills.length)

      // 计价币：按次调用统一以 USDC 结算（082），订阅价沿用发布链原生币。
      const payloadCurrency = form.pricingType === 'per-use' ? 'USDC' : publishCurrency
      const { privatePayload } = buildAgentPayloads(form, payloadCurrency)

      // 平台托管 payload 密钥（每 Agent 一把）：用其公钥 ECIES 包裹 AES key。
      // 若网关不可用则本地兜底（不阻断发布），成功后会提示下载私钥。
      const keyMaterial = await claimPayloadKey(accessToken)
      const { keyId, publicKey, payloadKeyMode } = keyMaterial
      const { encrypted, eciesEncryptedKey } = encryptAgentPayload(privatePayload, publicKey)

      const cid = await uploadEncryptedPayload({
        encryptedData: encrypted.data, form, tagList, payloadCurrency, t,
      })
      setIpfsHash(cid)

      const tokenURI = `https://indigo-peaceful-mackerel-164.mypinata.cloud/ipfs/${cid}`
      const metadataPairs = buildMetadataPairs({ form, eciesEncryptedKey, payloadKeyMode, keyId, cid })

      const hash = await registerAgentWithMetadata(tokenURI, metadataPairs)
      if (hash) {
        setTxHash(hash)
        // 本地兜底密钥：平台未托管，发布成功后立即把私钥交给作者下载。
        if (!keyMaterial.hosted && keyMaterial.privateKey) downloadLocalPrivateKey(keyMaterial)
        // 本次发布已消费该密钥：清空，使下一次发布换新的一把（每 Agent 一把）。
        claimedKeyRef.current = null
        try {
          const newAgentId = await readRegisteredAgentId(hash)
          if (newAgentId !== null) {
            setPublishedAgentId(newAgentId)
            await bindSandbox(newAgentId)
          }
        } catch (e) {
          console.warn('[Studio] 解析 agentId 失败（不影响发布，上架时可手动填写）:', e)
        }
      }
    } catch (e: any) {
      setError(e.message || t('studioContext.publishFailed'))
    } finally { setPublishing(false) }
  }, [
    form, registerAgentWithMetadata, isGatewayAuth, authLoading, authenticate, publishCentral,
    isConnected, claimPayloadKey, t, publishChain, publishChainKey, publishCurrency,
    readRegisteredAgentId, accessToken, bindSandbox, claimedKeyRef, clearListingResultRef,
    setError, setPublishing,
  ])

  /** 从草稿恢复上次的发布结果。 */
  const applyDraftResult = useCallback((result: StudioDraftResult) => {
    setTxHash(result.txHash)
    setIpfsHash(result.ipfsHash)
    setPublishedAgentId(result.publishedAgentId)
    setPublishedChain(result.publishedChain)
  }, [])
  applyDraftResultRef.current = applyDraftResult

  /** resetDraft 时清空本次发布结果。 */
  const resetPublish = useCallback(() => {
    setTxHash(null)
    setIpfsHash(null)
    setPublishedAgentId(null)
    setPublishedChain(null)
  }, [])
  resetPublishRef.current = resetPublish

  return {
    txHash, ipfsHash, publishedAgentId, publishedChain,
    isConfirming, publish, publishCentral, applyDraftResult,
  }
}
