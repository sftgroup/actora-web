// components/studio/context/publish-chain.ts — 链上发布的载荷构造、加密、IPFS 与元数据
import { encryptPayload, generateAesKey, eciesEncrypt } from '@actora/sdk/core'
import type { AgentPayload, AgentPrivatePayload, EncryptedPayload } from '@actora/sdk/core'
import type { TFunction } from 'i18next'
import { perCallUsdCents, type AgentForm } from '../types'

/** 构造链上 agentPayload 与对应的加密私有载荷（两者必须来自同一份表单）。 */
export function buildAgentPayloads(form: AgentForm, payloadCurrency: string): {
  agentPayload: AgentPayload
  privatePayload: AgentPrivatePayload
} {
  const tagList = form.tags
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
      currency: payloadCurrency,
      amount: form.price || '0',
    },
    skills: form.skills.map(s => {
      const endpoint = s.endpoint?.trim() ?? ''
      return {
        name: s.name,
        description: s.description,
        version: '1.0.0',
        inputSchema: { type: 'object' as const, properties: {} },
        // 技能级端点：声明该技能由发布者的 MCP 服务执行（此前该字段收集后直接丢弃）。
        ...(endpoint ? { execution: { type: 'mcp' as const, toolName: s.name, endpoint } } : {}),
      }
    }),
    // MCP 服务地址即上架时填写的对外端点（发布时尚可为空，上架前补齐）。
    mcp: { type: 'http' as const, url: form.listing.endpoint.trim() },
  }

  const privatePayload: AgentPrivatePayload = {
    prompt: agentPayload.prompt,
    skills: agentPayload.skills,
    mcp: agentPayload.mcp,
  }
  return { agentPayload, privatePayload }
}

/**
 * 加密私有载荷，并用平台托管公钥 ECIES 包裹 AES key。
 * 私钥由平台用 KEK 加密保管、绝不明文上链；返回的 keyId 写进链上属性。
 */
export function encryptAgentPayload(
  privatePayload: AgentPrivatePayload,
  publicKey: string,
): { encrypted: EncryptedPayload; eciesEncryptedKey: string } {
  const aesKey = generateAesKey()
  const encrypted: EncryptedPayload = encryptPayload(privatePayload, aesKey)
  const eciesEncryptedKey = eciesEncrypt(aesKey, publicKey)
  return { encrypted, eciesEncryptedKey }
}

/** 加密负载上传到 IPFS（经服务端代理，Pinata JWT 由服务端持有，浏览器不接触密钥）。 */
export async function uploadEncryptedPayload({
  encryptedData,
  form,
  tagList,
  payloadCurrency,
  t,
}: {
  encryptedData: unknown
  form: AgentForm
  tagList: string[]
  payloadCurrency: string
  t: TFunction
}): Promise<string> {
  try {
    const res = await fetch('/api/ipfs/upload-json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        encrypted_data: encryptedData,
        metadata: {
          name: form.name, description: form.description,
          tags: tagList,
          category: form.category || 'other',
          pricing: { type: form.pricingType, amount: form.price || '0', currency: payloadCurrency },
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
    return data.IpfsHash
  } catch (err) {
    // 不做降级发布：`local-<ts>` CID 无法被订阅者拉取，百分号编码的 data URI
    // 也不被 SDK `parseTokenURIJSON` 接受（只认 base64）。降级只会产出
    // 「能上架、不能解密使用」的 Agent，宁可阻断让作者重试。
    console.warn('IPFS 上传失败，已阻断发布:', err)
    throw err instanceof Error ? err : new Error(String(err))
  }
}

/**
 * 链上属性一律写**明文文本**：`stringToBytes` 负责 UTF-8 → bytes 的编码。
 * 历史上这里先转成 `0x…` 十六进制字符串，等于编码了两次。
 */
export function buildMetadataPairs({
  form,
  eciesEncryptedKey,
  payloadKeyMode,
  keyId,
  cid,
}: {
  form: AgentForm
  eciesEncryptedKey: string
  payloadKeyMode: string
  keyId: string
  cid: string
}): Array<{ key: string; value: string }> {
  const priceUsdCents = perCallUsdCents(form.price)
  const metadataPairs = [
    { key: 'name', value: form.name },
    { key: 'description', value: form.description },
    { key: 'category', value: form.category || 'other' },
    { key: 'pricing_type', value: form.pricingType },
    // 082：按次价的权威口径是美元美分（USDC 结算）。这里不再写 `price_wei`，
    // 计费只认 `agent_listings.price_usd_cents`。
    { key: 'price_usd_cents', value: String(priceUsdCents) },
    // 托管密钥链上属性：值按 SDK 约定写明文文本，与 SDK `getAttributes()` 解码口径一致。
    { key: 'eciesEncryptedKey', value: eciesEncryptedKey },
    { key: 'payload_key_mode', value: payloadKeyMode },
    { key: 'payload_key_id', value: keyId },
    { key: 'encryptedPayloadCid', value: cid },
  ]
  // 技能名镜像到链上，索引器据此回填 `agents.skills`。
  const skillNames = form.skills.map(s => s.name.trim()).filter(Boolean)
  if (skillNames.length > 0) {
    metadataPairs.push({ key: 'skills', value: JSON.stringify(skillNames) })
  }
  if (form.tags.length > 0) {
    metadataPairs.push({ key: 'tags', value: form.tags.join(',') })
  }
  return metadataPairs
}
