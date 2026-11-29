// components/studio/context/listing-api.ts — 上架认领、默认 LLM Key 预检与结果解析
import type { TFunction } from 'i18next'
import { gatewayFetch, gatewayFetchAuthed } from '@/lib/gateway'
import { perCallUsdCents, type AgentForm } from '../types'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

/** 上架认领用到的钱包能力（只需 personal_sign）。 */
export interface ListingWalletClient {
  signMessage(args: { account: `0x${string}`; message: string }): Promise<`0x${string}`>
}

/** 首次上架前必须认领（platform_agents.source='claimed'）；这里用一次 personal_sign 完成。 */
export async function claimPublishedAgent({
  chain,
  agentId,
  address,
  walletClient,
  t,
}: {
  chain: SubscriptionChainKey
  agentId: number
  address: `0x${string}` | undefined
  walletClient: ListingWalletClient | undefined
  t: TFunction
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!address || !walletClient) {
    return { ok: false, error: t('studioContext.listingNeedWallet') }
  }
  try {
    const challengeRes = await gatewayFetchAuthed('/api/v1/agent-claims/challenge', {
      method: 'POST',
      body: { chain, agentId, ownerAddress: address },
    })
    const challenge = await challengeRes.json().catch(() => null) as { message?: string; nonce?: string; error?: string } | null
    if (!challengeRes.ok || !challenge?.message || !challenge?.nonce) {
      return { ok: false, error: challenge?.error || t('studioContext.listingClaimFailed') }
    }
    const signature = await walletClient.signMessage({ account: address, message: challenge.message })
    const claimRes = await gatewayFetchAuthed('/api/v1/agent-claims/claim', {
      method: 'POST',
      body: { chain, agentId, nonce: challenge.nonce, signature },
    })
    const claimBody = await claimRes.json().catch(() => null) as { error?: string } | null
    if (!claimRes.ok) {
      return { ok: false, error: claimBody?.error || t('studioContext.listingClaimFailed') }
    }
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: e?.message || t('studioContext.listingClaimFailed') }
  }
}

/**
 * 游客与外部 x402 调用需要可执行的模型：租户默认 BYOK 密钥，**或**该 Agent 已开启
 * 平台模型兜底（use_platform_llm）。只看 BYOK 会让已开兜底的开发者被无谓拦一次。
 * 检测失败（网关异常 / 旧版本无此接口）按「有」处理，不阻断上架主流程。
 */
export async function hasDefaultModel({
  accessToken,
  publishedAgentId,
  publishedChain,
}: {
  accessToken: string
  publishedAgentId: number | null
  publishedChain: SubscriptionChainKey | 'central' | null
}): Promise<boolean> {
  let hasDefault = true
  try {
    const keysRes = await gatewayFetchAuthed('/api/v1/tenant/keys', { token: accessToken })
    if (keysRes.ok) {
      const keysBody = (await keysRes.json().catch(() => null)) as
        | { keys?: Array<{ is_active?: boolean; is_default?: boolean }> }
        | null
      hasDefault = (keysBody?.keys ?? []).some((k) => k.is_active === true && k.is_default === true)
    }
  } catch {
    hasDefault = true
  }
  if (!hasDefault && publishedAgentId !== null && publishedChain) {
    try {
      const fallbackRes = await gatewayFetch(`/api/v1/agents/${publishedChain}/${publishedAgentId}/platform-llm`)
      if (fallbackRes.ok) {
        const body = (await fallbackRes.json().catch(() => null)) as { enabled?: boolean } | null
        hasDefault = body?.enabled === true
      }
    } catch {
      // 读不到兜底开关时维持「无密钥」判断，仍交给用户确认（可继续上架）。
    }
  }
  return hasDefault
}

export interface ListingPayload {
  endpoint: string
  protocol: AgentForm['listing']['protocol']
  tags: string[]
  visibility: AgentForm['listing']['visibility']
  pricingType: 'subscription' | 'per_call'
  priceUsdCents: number | null
  paymentLinkUrl: string | null
  paymentWebhookSecret?: string
}

/** 082：按次价以美元美分为权威值（结算固定 USDC），不再换算原生币 wei。 */
export function buildListingPayload(form: AgentForm): ListingPayload {
  const priceUsdCents = perCallUsdCents(form.price)
  return {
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
}

export function putAgentListing({
  chain,
  agentId,
  accessToken,
  body,
}: {
  chain: SubscriptionChainKey | 'central'
  agentId: number
  accessToken: string
  body: ListingPayload
}): Promise<Response> {
  return gatewayFetchAuthed(`/api/v1/agent-listings/${chain}/${agentId}`, {
    method: 'PUT',
    token: accessToken,
    body,
  })
}

export type ListingOutcome =
  | { kind: 'probe-failed'; retryAfter: string | null }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; status: 'live' | 'platform' }

/** 解析 PUT /agent-listings 的响应：探活失败（422）返回 24h 冷却，不隐藏失败原因。 */
export function parseListingResponse(res: Response, data: any, t: TFunction): ListingOutcome {
  if (res.status === 422 && data?.error === 'PROBE_FAILED') {
    return { kind: 'probe-failed', retryAfter: data?.retryAfter ?? null }
  }
  if (!res.ok) {
    // 网关对可预期的 400 会同时返回 error 码与人类可读的 message，优先展示 message。
    const serverMessage = typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : null
    return {
      kind: 'error',
      message: data?.error === 'WALLET_NOT_BOUND'
        ? t('studioContext.listingWalletNotBound')
        : (serverMessage || (typeof data?.error === 'string' ? data.error : `HTTP_${res.status}`)),
    }
  }
  return { kind: 'ok', status: data?.listing?.status === 'platform' ? 'platform' : 'live' }
}
