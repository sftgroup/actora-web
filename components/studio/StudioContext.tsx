// components/studio/StudioContext.tsx — Shared state for Studio sub-routes
'use client'

import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import { useAccount } from 'wagmi'
import { useOnChainAgentRegistry as useAgentRegistry } from '@/components/agent/hooks/useAgentRegistry'
import { packAgentForPublish, encryptPayload, generateAesKey } from '@actora/sdk/core'
import type { AgentPayload, AgentPrivatePayload, EncryptedPayload, PackResult } from '@actora/sdk/core'
import { makeEmptyForm, type AgentForm } from './types'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'
import { NATIVE_SYMBOL } from '@/lib/contract-addresses'
import { useTranslation } from 'react-i18next'

// 链上发布（registerWithMetadata）固定走 OxaChain —— useOnChainAgentRegistry 的 register*
// 写操作绑定该链（见 components/agent/hooks/useAgentRegistry.ts 顶部说明），因此计价币就是
// 该链原生币。链上 agentPayload 与上传 IPFS 的 metadata 必须取同一个值，否则同一次发布会
// 产生两份互相矛盾的计价声明（此前一处写 'OXA'、另一处写 'ETH'）。
export const PUBLISH_CHAIN = 'oxachain' as const
export const PUBLISH_CURRENCY = NATIVE_SYMBOL[PUBLISH_CHAIN]

interface StudioCtx {
  form: AgentForm
  setForm: (f: AgentForm | ((prev: AgentForm) => AgentForm)) => void
  fieldErrors: Record<string, string>
  setFieldErrors: (e: Record<string, string>) => void
  publishing: boolean
  error: string | null
  txHash: string | null
  ipfsHash: string | null
  isConnected: boolean
  isConfirming: boolean
  publish: () => Promise<void>
  addSkill: () => void
  updateSkill: (i: number, field: string, value: string) => void
  removeSkill: (i: number) => void
}

const StudioCtx = createContext<StudioCtx | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { isConnected, address } = useAccount()
  const { registerAgentWithMetadata, isConfirming } = useAgentRegistry()
  // 中心化发布需要 Gateway JWT（注册用户 access_token）；lazy 触发，避免进页面就弹签名。
  const { accessToken, isLoading: authLoading, isAuthenticated: isGatewayAuth, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [form, setForm] = useState<AgentForm>(makeEmptyForm())
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [ipfsHash, setIpfsHash] = useState<string | null>(null)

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
    const base = GATEWAY_URL
    const res = await fetch(`${base}/api/v1/agents/central`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        name: form.name,
        description: form.description,
        tags: form.tags,
        capabilities: ['chat', 'mcp'],
        skills: form.skills.map(s => s.name),
        category: form.category || 'other',
      }),
    })
    const data = await res.json().catch(() => null) as { agent?: { id: number } } | null
    if (!res.ok || !data?.agent) {
      throw new Error((data as unknown as { error?: string } | null)?.error || t('studioContext.centralPublishFailed', { status: res.status }))
    }
    const agentId = data.agent.id
    // 默认周期计划（与链上订阅同一付费通道：x402 周期支付）。
    const planRes = await fetch(`${base}/api/v1/agents/central/${agentId}/plans`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ priceWei, period: form.planPeriod }),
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
        return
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
          currency: PUBLISH_CURRENCY,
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
      packAgentForPublish(agentPayload, '', aesKey)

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
              pricing: { type: form.pricingType, amount: form.price || '0', currency: PUBLISH_CURRENCY },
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
        console.warn('IPFS 上传失败，降级为 data URI 发布:', err)
        cid = `local-${Date.now()}`
      }
      setIpfsHash(cid)

      const tokenURI = cid.startsWith('local-')
        ? `data:application/json,${encodeURIComponent(encrypted.data)}`
        : `https://indigo-peaceful-mackerel-164.mypinata.cloud/ipfs/${cid}`

      const metadataPairs = [
        { key: 'name', value: `0x${Buffer.from(form.name, 'utf8').toString('hex')}` },
        { key: 'description', value: `0x${Buffer.from(form.description, 'utf8').toString('hex')}` },
        { key: 'category', value: `0x${Buffer.from(form.category || 'other', 'utf8').toString('hex')}` },
        { key: 'pricing_type', value: `0x${Buffer.from(form.pricingType, 'utf8').toString('hex')}` },
        { key: 'price_wei', value: `0x${Buffer.from(String(Math.floor(Number(form.price || '0') * 1e18)), 'utf8').toString('hex')}` },
        { key: 'aes_key_hex', value: `0x${aesKey}` },
      ]
      if (tagList.length > 0) {
        metadataPairs.push({ key: 'tags', value: `0x${Buffer.from(tagList.join(','), 'utf8').toString('hex')}` })
      }

      const hash = await registerAgentWithMetadata(tokenURI, metadataPairs)
      if (hash) setTxHash(hash)
    } catch (e: any) {
      setError(e.message || t('studioContext.publishFailed'))
    } finally { setPublishing(false) }
  }, [form, registerAgentWithMetadata, isGatewayAuth, authLoading, authenticate, publishCentral, isConnected, t])

  return (
    <StudioCtx.Provider value={{
      form, setForm, fieldErrors, setFieldErrors,
      publishing, error, txHash, ipfsHash,
      isConnected, isConfirming,
      publish, addSkill, updateSkill, removeSkill,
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
