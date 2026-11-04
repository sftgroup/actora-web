// components/studio/StudioContext.tsx — Shared state for Studio sub-routes
'use client'

import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'
import { useAccount, useChainId, usePublicClient, useWalletClient } from 'wagmi'
import { useOnChainAgentRegistry as useAgentRegistry } from '@/components/agent/hooks/useAgentRegistry'
import { encryptPayload, generateAesKey, eciesEncrypt, generateKeyPair } from '@actora/sdk/core'
import type { AgentPayload, AgentPrivatePayload, EncryptedPayload } from '@actora/sdk/core'
import { makeEmptyForm, validateListing, type AgentForm } from './types'
import { IDENTITY_REGISTRY_ABI } from '@/abis/IdentityRegistry'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'
import {
  CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN,
  NATIVE_SYMBOL, publicChainFromChainId, DEFAULT_CHAIN_KEY, PUBLIC_CHAINS, type SubscriptionChainKey,
} from '@/lib/contract-addresses'
import { useTranslation } from 'react-i18next'

// 链上发布不再固定走某条链：**发布链 = 用户钱包当前所在的对外市场链**
// （PUBLIC_CHAINS = BSC / Ethereum / Base）。计价币随发布链取该链原生币，且链上 agentPayload
// 与上传 IPFS 的 metadata 必须取同一个值，否则同一次发布会产生两份互相矛盾的计价声明。
const SUPPORTED_CHAINS_LABEL = PUBLIC_CHAINS.join(' / ')

/** 一次发布所用的 payload 密钥材料。hosted=false 表示网关不可用时的本地兜底。 */
interface PayloadKeyMaterial {
  keyId: string
  publicKey: string
  payloadKeyMode: string
  hosted: boolean
  /** 仅本地兜底时存在（hosted 时私钥由平台保管、绝不回传浏览器）。 */
  privateKey?: string
}

/** 本地兜底密钥的私钥下载（仅在网关申领失败、发布仍继续时调用）。 */
function downloadLocalPrivateKey(m: PayloadKeyMaterial): void {
  const blob = new Blob([
    JSON.stringify({
      keyId: m.keyId,
      payloadKeyMode: m.payloadKeyMode,
      publicKey: m.publicKey,
      privateKey: m.privateKey,
      exportedAt: new Date().toISOString(),
    }, null, 2),
  ], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `actora-payload-key-${m.keyId}.json`
  a.click()
  URL.revokeObjectURL(url)
}

interface StudioCtx {
  form: AgentForm
  setForm: (f: AgentForm | ((prev: AgentForm) => AgentForm)) => void
  fieldErrors: Record<string, string>
  setFieldErrors: (e: Record<string, string>) => void
  publishing: boolean
  error: string | null
  /** 非致命提示（如：网关不可用 → 本地生成密钥，需自行保存私钥）。 */
  keyWarning: string | null
  txHash: string | null
  ipfsHash: string | null
  isConnected: boolean
  isConfirming: boolean
  /** 本次发布所用的对外市场链（= 用户钱包当前所在链；不在对外链时退到默认链）。 */
  publishChain: SubscriptionChainKey
  /** 发布计价币，随 publishChain 取该链原生币。 */
  publishCurrency: string
  /** 本次发布解析出的 agentId（中心化为负 ID）。 */
  publishedAgentId: number | null
  /** 本次发布所在链：bsc/ethereum/base 或 central。 */
  publishedChain: SubscriptionChainKey | 'central' | null
  listingBusy: boolean
  listingError: string | null
  /** 上架结果：探活通过 live，失败 failed（带 24h 冷却重试时间），平台托管 platform（无外部端点）。 */
  listingResult: { status: 'live' | 'failed' | 'platform'; retryAfter: string | null } | null
  publish: () => Promise<void>
  /** 额外一步：把已发布的 Agent 上架到市场（发布本身不会上架）。 */
  listToMarket: () => Promise<void>
  addSkill: () => void
  updateSkill: (i: number, field: string, value: string) => void
  removeSkill: (i: number) => void
}

const StudioCtx = createContext<StudioCtx | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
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

  const [form, setForm] = useState<AgentForm>(makeEmptyForm())
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [keyWarning, setKeyWarning] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [ipfsHash, setIpfsHash] = useState<string | null>(null)
  // 上架与发布解耦：发布只产出 agentId，上架是发布成功后单独的一次动作。
  const [publishedAgentId, setPublishedAgentId] = useState<number | null>(null)
  const [publishedChain, setPublishedChain] = useState<SubscriptionChainKey | 'central' | null>(null)
  const [listingBusy, setListingBusy] = useState(false)
  const [listingError, setListingError] = useState<string | null>(null)
  const [listingResult, setListingResult] = useState<{ status: 'live' | 'failed' | 'platform'; retryAfter: string | null } | null>(null)

  /** 读取当前钱包在该链上持有的 agentId 列表（发布前后做差集，解析本次新增的 id）。 */
  const readOwnedAgentIds = useCallback(async (): Promise<number[]> => {
    if (!publicClient || !address) return []
    const ids = await publicClient.readContract({
      address: CHAIN_CONTRACTS[publishChain].identityRegistry,
      abi: IDENTITY_REGISTRY_ABI,
      functionName: 'getAgentsByOwner',
      args: [address],
    }) as unknown as readonly bigint[]
    return ids.map((v) => Number(v))
  }, [publicClient, address, publishChain])

  // 本次发布已申领的 payload 密钥：失败重试时复用同一把（避免产生未绑定的孤儿
  // 密钥），发布成功后清空（下次发布换新的一把，保持「每个 Agent 一把」）。
  const claimedKeyRef = useRef<PayloadKeyMaterial | null>(null)

  /**
   * 申领一把发布用 payload 密钥。优先向网关申领托管密钥；若网关不可用
   * （网络错误 / 503），则本地兜底生成密钥对、发布继续，并在成功后就提示下载私钥。
   * 结果按发布会话缓存，重试复用。
   */
  const claimPayloadKey = useCallback(async (token: string): Promise<PayloadKeyMaterial> => {
    const cached = claimedKeyRef.current
    if (cached) {
      setKeyWarning(cached.hosted ? null : t('studioContext.payloadKeyLocalFallback'))
      return cached
    }
    try {
      const res = await gatewayFetchAuthed('/api/v1/agents/payload-keys', { method: 'POST', token })
      const data = (await res.json().catch(() => null)) as
        | { key?: { keyId: string; publicKey: string; payloadKeyMode: string }; error?: string }
        | null
      if (!res.ok || !data?.key?.publicKey) {
        throw new Error(data?.error || t('studioContext.payloadKeyIssueFailed', { status: res.status }))
      }
      const material: PayloadKeyMaterial = {
        keyId: data.key.keyId,
        publicKey: data.key.publicKey,
        payloadKeyMode: data.key.payloadKeyMode,
        hosted: true,
      }
      claimedKeyRef.current = material
      setKeyWarning(null)
      return material
    } catch (err) {
      console.warn('[Studio] hosted payload key unavailable — falling back to a locally generated key:', err)
      const { privateKey, publicKey } = generateKeyPair()
      const material: PayloadKeyMaterial = {
        keyId: crypto.randomUUID(),
        publicKey,
        payloadKeyMode: 'local',
        hosted: false,
        privateKey,
      }
      claimedKeyRef.current = material
      setKeyWarning(t('studioContext.payloadKeyLocalFallback'))
      return material
    }
  }, [t])

  const addSkill = () => setForm(prev => ({ ...prev, skills: [...prev.skills, { name: '', description: '', endpoint: '' }] }))
  const updateSkill = (i: number, field: string, value: string) => {
    setForm(prev => {
      const skills = [...prev.skills]
      skills[i] = { ...skills[i], [field]: value }
      return { ...prev, skills }
    })
  }
  const removeSkill = (i: number) => setForm(prev => ({ ...prev, skills: prev.skills.filter((_, idx) => idx !== i) }))

  // ── 中心化发布：POST /api/v1/agents/central（owner = JWT 钱包），并建默认周期计划 ──
  const publishCentral = useCallback(async () => {
    if (!isConnected || !address) throw new Error(t('studioContext.walletNotConnected'))
    if (!isGatewayAuth || !accessToken) {
      setError(t('studioContext.gatewayAuthRequired'))
      throw new Error(t('studioContext.gatewayAuthRequired'))
    }
    const priceWei = BigInt(Math.floor(Number(form.price || '0') * 1e18)).toString()
    const res = await gatewayFetchAuthed('/api/v1/agents/central', {
      method: 'POST',
      token: accessToken,
      body: {
        name: form.name,
        description: form.description,
        tags: form.tags,
        capabilities: ['chat', 'mcp'],
        skills: form.skills.map(s => s.name),
        category: form.category || 'other',
      },
    })
    const data = await res.json().catch(() => null) as {
      agent?: { id: number }
      error?: string
      code?: string
      limit?: number
      plan?: string
    } | null
    if (!res.ok || !data?.agent) {
      // T6：托管额度用尽 → 提示升级套餐（而不是展示错误码）。
      if (data?.code === 'AGENT_LIMIT_REACHED') {
        throw new Error(t('studioContext.agentLimitReached', { limit: data.limit ?? 0, plan: data.plan ?? 'free' }))
      }
      throw new Error(data?.error || t('studioContext.centralPublishFailed', { status: res.status }))
    }
    const agentId = data.agent.id
    // 默认周期计划（与链上订阅同一付费通道：x402 周期支付）。
    const planRes = await gatewayFetchAuthed(`/api/v1/agents/central/${agentId}/plans`, {
      method: 'POST',
      token: accessToken,
      body: { priceWei, period: form.planPeriod },
    })
    if (!planRes.ok) {
      const body = await planRes.json().catch(() => null) as { error?: string } | null
      throw new Error(body?.error || t('studioContext.planCreateFailed'))
    }
    return { agentId }
  }, [isConnected, address, isGatewayAuth, accessToken, form, t])

  const publish = useCallback(async () => {
    console.log('[Studio] publish() called, isConnected:', isConnected, 'form.name:', form.name, 'method:', form.publishMethod)
    setPublishing(true); setError(null)
    // 新一次发布：清空上一次的 agentId / 上架结果，避免「上架」指向旧 Agent。
    setPublishedAgentId(null)
    setPublishedChain(null)
    setListingError(null)
    setListingResult(null)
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

      const agentPayload: AgentPayload = {
        name: form.name,
        description: form.description,
        prompt: form.prompt,
        version: '1.0.0',
        tags: tagList,
        category: (form.category || 'other') as AgentPayload['category'],
        capabilities: ['chat', 'mcp'],
        supportedTasks: ['conversation', 'data-analysis'],
        communicationProtocol: 'mcp',
        authenticationMethod: 'ecdsa',
        pricing: {
          type: form.pricingType === 'subscription' ? 'subscription' as const : 'pay_per_use' as const,
          currency: publishCurrency,
          amount: form.price || '0',
        },
        skills: form.skills.map(s => ({
          name: s.name,
          description: s.description,
          version: '1.0.0',
          inputSchema: { type: 'object' as const, properties: {} },
          execution: undefined,
        })),
        mcp: { type: 'http' as const, url: '' },
      }

      const privatePayload: AgentPrivatePayload = {
        prompt: agentPayload.prompt,
        skills: agentPayload.skills,
        mcp: agentPayload.mcp,
      }
      const aesKey = generateAesKey()
      const encrypted: EncryptedPayload = encryptPayload(privatePayload, aesKey)

      // 平台托管 payload 密钥（每 Agent 一把）：优先向网关申领一把全新的 secp256k1
      // 密钥对，用其公钥 ECIES 包裹 AES key。私钥由平台用 KEK 加密保管、绝不
      // 明文上链；作者可在 Studio 里随时导出。返回的 keyId 写进链上属性
      // `payload_key_id`，使 agentId → keyId → 公钥 的绑定在链上永久可查。
      // 若网关不可用则本地兜底（不阻断发布），成功后会提示下载私钥。
      const keyMaterial = await claimPayloadKey(accessToken)
      const { keyId, publicKey, payloadKeyMode } = keyMaterial
      const eciesEncryptedKey = eciesEncrypt(aesKey, publicKey)

      // 加密负载上传到 IPFS（经服务端代理，Pinata JWT 由服务端持有，浏览器不接触密钥）
      let cid: string
      try {
        const res = await fetch('/api/ipfs/upload-json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            encrypted_data: encrypted.data,
            metadata: {
              name: form.name, description: form.description,
              tags: tagList,
              category: form.category || 'other',
              pricing: { type: form.pricingType, amount: form.price || '0', currency: publishCurrency },
              version: '1.0.0',
            },
            schema_version: 'actora/v2',
          })
        })
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error || t('studioContext.ipfsUploadFailed', { status: res.status }))
        }
        const data = (await res.json()) as { IpfsHash?: string }
        if (!data.IpfsHash) throw new Error(t('studioContext.ipfsMissingCid'))
        cid = data.IpfsHash
      } catch (err) {
        // 不做降级发布：`local-<ts>` CID 无法被订阅者拉取，百分号编码的 data URI
        // 也不被 SDK `parseTokenURIJSON` 接受（只认 base64）。降级只会产出
        // 「能上架、不能解密使用」的 Agent，宁可阻断让作者重试。
        console.warn('IPFS 上传失败，已阻断发布:', err)
        throw err instanceof Error ? err : new Error(String(err))
      }
      setIpfsHash(cid)

      const tokenURI = `https://indigo-peaceful-mackerel-164.mypinata.cloud/ipfs/${cid}`

      const metadataPairs = [
        { key: 'name', value: `0x${Buffer.from(form.name, 'utf8').toString('hex')}` },
        { key: 'description', value: `0x${Buffer.from(form.description, 'utf8').toString('hex')}` },
        { key: 'category', value: `0x${Buffer.from(form.category || 'other', 'utf8').toString('hex')}` },
        { key: 'pricing_type', value: `0x${Buffer.from(form.pricingType, 'utf8').toString('hex')}` },
        { key: 'price_wei', value: `0x${Buffer.from(String(Math.floor(Number(form.price || '0') * 1e18)), 'utf8').toString('hex')}` },
        // 托管密钥链上属性。值按 SDK 约定写**明文文本**（写入合约时再 UTF-8 编码为
        // bytes），与 SDK `getAttributes()` / 索引器的解码口径一致：
        //   eciesEncryptedKey   — 用托管公钥 ECIES 包裹后的 AES key（替代原先的明文
        //                         `aes_key_hex`，链上再也拿不到可直接解密的密钥）
        //   payload_key_mode    — 'hosted'（平台托管，区别于 v1/v2/v3 客户端派生）
        //   payload_key_id      — 网关托管密钥 id，使 agentId → keyId 绑定链上可查
        //   encryptedPayloadCid — 加密载荷 CID，供持有导出私钥的一方定位并解密
        { key: 'eciesEncryptedKey', value: eciesEncryptedKey },
        { key: 'payload_key_mode', value: payloadKeyMode },
        { key: 'payload_key_id', value: keyId },
        { key: 'encryptedPayloadCid', value: cid },
      ]
      if (tagList.length > 0) {
        metadataPairs.push({ key: 'tags', value: `0x${Buffer.from(tagList.join(','), 'utf8').toString('hex')}` })
      }

      // 发布前快照持仓：交易确认后用差集取本次新增的 agentId（上架接口需要它，
      // 而 registerWithMetadata 只返回 txHash）。快照失败不阻断发布。
      let ownedBefore: number[] = []
      try { ownedBefore = await readOwnedAgentIds() } catch { ownedBefore = [] }

      const hash = await registerAgentWithMetadata(tokenURI, metadataPairs)
      if (hash) {
        setTxHash(hash)
        // 本地兜底密钥：平台未托管，发布成功后立即把私钥交给作者下载。
        if (!keyMaterial.hosted && keyMaterial.privateKey) downloadLocalPrivateKey(keyMaterial)
        // 本次发布已消费该密钥：清空，使下一次发布换新的一把（每 Agent 一把）。
        claimedKeyRef.current = null
        try {
          await publicClient?.waitForTransactionReceipt({ hash })
          const ownedAfter = await readOwnedAgentIds()
          const fresh = ownedAfter.filter((id) => !ownedBefore.includes(id))
          if (fresh.length > 0) setPublishedAgentId(Math.max(...fresh))
        } catch (e) {
          console.warn('[Studio] 解析 agentId 失败（不影响发布，上架时可手动填写）:', e)
        }
      }
    } catch (e: any) {
      setError(e.message || t('studioContext.publishFailed'))
    } finally { setPublishing(false) }
  }, [form, registerAgentWithMetadata, isGatewayAuth, authLoading, authenticate, publishCentral, isConnected, claimPayloadKey, t, publishChain, publishChainKey, publishCurrency, readOwnedAgentIds, publicClient, accessToken])

  /** 首次上架前必须认领（platform_agents.source='claimed'）；这里用一次 personal_sign 完成。 */
  const claimPublishedAgent = useCallback(async (agentId: number): Promise<boolean> => {
    if (!address || !walletClient) {
      setListingError(t('studioContext.listingNeedWallet'))
      return false
    }
    try {
      const challengeRes = await gatewayFetchAuthed('/api/v1/agent-claims/challenge', {
        method: 'POST',
        body: { chain: publishChain, agentId, ownerAddress: address },
      })
      const challenge = await challengeRes.json().catch(() => null) as { message?: string; nonce?: string; error?: string } | null
      if (!challengeRes.ok || !challenge?.message || !challenge?.nonce) {
        setListingError(challenge?.error || t('studioContext.listingClaimFailed'))
        return false
      }
      const signature = await walletClient.signMessage({ account: address, message: challenge.message })
      const claimRes = await gatewayFetchAuthed('/api/v1/agent-claims/claim', {
        method: 'POST',
        body: { chain: publishChain, agentId, nonce: challenge.nonce, signature },
      })
      const claimBody = await claimRes.json().catch(() => null) as { error?: string } | null
      if (!claimRes.ok) {
        setListingError(claimBody?.error || t('studioContext.listingClaimFailed'))
        return false
      }
      return true
    } catch (e: any) {
      setListingError(e?.message || t('studioContext.listingClaimFailed'))
      return false
    }
  }, [address, walletClient, publishChain, t])

  /**
   * 上架到市场 —— **独立于发布的一次点击**。
   * 顺序：校验上架配置 → PUT /agent-listings → 403 NOT_CLAIMED 时先签名认领再重试一次。
   * 探活失败（422 PROBE_FAILED）返回 24h 冷却，不隐藏失败原因。
   */
  const listToMarket = useCallback(async () => {
    setListingError(null)
    setListingResult(null)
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

    // 082：按次价以美元美分为权威值（结算固定 USDC），不再换算原生币 wei。
    const priceUsdCents = form.price ? Math.round(Number(form.price) * 100) : null
    const payload = {
      endpoint: form.listing.endpoint.trim(),
      protocol: form.listing.protocol,
      tags: form.tags,
      visibility: form.listing.visibility,
      pricingType: form.pricingType === 'subscription' ? 'subscription' : 'per_call',
      priceUsdCents: priceUsdCents && priceUsdCents > 0 ? priceUsdCents : null,
      paymentLinkUrl: form.listing.paymentLinkUrl.trim() || null,
      // 留空 → 不传字段（后端保持原密钥）；填了 → 覆盖。
      ...(form.listing.paymentWebhookSecret.trim()
        ? { paymentWebhookSecret: form.listing.paymentWebhookSecret.trim() }
        : {}),
    }
    const putListing = () => gatewayFetchAuthed(
      `/api/v1/agent-listings/${listingChain}/${publishedAgentId}`,
      { method: 'PUT', token: accessToken, body: payload },
    )

    setListingBusy(true)
    try {
      let res = await putListing()
      let data = await res.json().catch(() => null) as any

      // 链上 Agent 首次上架前必须先认领；中心化 Agent 归属在平台库，无需认领。
      if (listingChain !== 'central' && res.status === 403 && data?.error === 'NOT_CLAIMED') {
        const claimed = await claimPublishedAgent(publishedAgentId)
        if (!claimed) return
        res = await putListing()
        data = await res.json().catch(() => null)
      }

      if (res.status === 422 && data?.error === 'PROBE_FAILED') {
        setListingResult({ status: 'failed', retryAfter: data?.retryAfter ?? null })
        return
      }
      if (!res.ok) {
        setListingError(
          data?.error === 'WALLET_NOT_BOUND'
            ? t('studioContext.listingWalletNotBound')
            : (typeof data?.error === 'string' ? data.error : `HTTP_${res.status}`),
        )
        return
      }
      setListingResult({
        status: data?.listing?.status === 'platform' ? 'platform' : 'live',
        retryAfter: null,
      })
    } catch (e: any) {
      setListingError(e?.message || t('studioContext.listingFailed'))
    } finally {
      setListingBusy(false)
    }
  }, [form, publishedAgentId, publishedChain, accessToken, claimPublishedAgent, t])

  return (
    <StudioCtx.Provider value={{
      form, setForm, fieldErrors, setFieldErrors,
      publishing, error, keyWarning, txHash, ipfsHash,
      isConnected, isConfirming,
      publishChain, publishCurrency,
      publishedAgentId, publishedChain, listingBusy, listingError, listingResult,
      publish, listToMarket, addSkill, updateSkill, removeSkill,
    }}>
      {children}
    </StudioCtx.Provider>
  )
}

export function useStudio(): StudioCtx {
  const ctx = useContext(StudioCtx)
  if (!ctx) throw new Error('useStudio must be used inside <StudioProvider>')
  return ctx
}
