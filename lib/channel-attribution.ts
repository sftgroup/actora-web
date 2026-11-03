// ---------------------------------------------------------------------------
// Actora — 渠道归因（docs/payment-architecture.md §6）
// ---------------------------------------------------------------------------
// 引荐渠道以 `?ref=CHANNEL_ID` 传入。首屏落地即写入 localStorage，之后站内
// 跳转（query 丢失）仍可归因；订阅成功后由客户端上报，网关按
// `(subscriber, agent_id, channel_id)` 幂等落库，分成 = amountPaid × share_bps。
// 上报是 best-effort：任何失败都不得影响支付主流程。
// ---------------------------------------------------------------------------

import { GATEWAY_URL } from '@/lib/gateway'

const CHANNEL_REF_KEY = 'actora_channel_ref'

/** 读取（并持久化）当前渠道 ID；URL 优先，其次历史值。 */
export function captureChannelRef(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const urlRef = new URLSearchParams(window.location.search).get('ref')
    if (urlRef) {
      try { window.localStorage.setItem(CHANNEL_REF_KEY, urlRef) } catch { /* 隐私模式 */ }
      return urlRef
    }
    return window.localStorage.getItem(CHANNEL_REF_KEY)
  } catch {
    return null
  }
}

export interface ChannelAttribution {
  subscriber: string
  agentId: number
  planId?: number
  /** 实付金额（原生币 wei 或稳定币最小单位）；报表按它算渠道分成。 */
  amountPaid?: string
  /** 结算币种：ERC-20 合约地址；省略 = 原生币（历史口径）。 */
  token?: string
  /** 币种精度（ERC-20 需带上，否则报表只能按最小单位展示）。 */
  decimals?: number
  /** 链上订阅交易哈希；x402 为转账哈希。用于链上溯源。 */
  txHash?: string
  blockNumber?: number
  expiresAt?: number
}

/** 订阅成功后上报归因；无 `?ref=` 时直接返回。 */
export async function reportChannelAttribution(opts: ChannelAttribution): Promise<void> {
  const channelId = captureChannelRef()
  if (!channelId) return
  try {
    await fetch(`${GATEWAY_URL}/api/v1/channel/attribute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriber: opts.subscriber,
        agentId: opts.agentId,
        planId: opts.planId,
        channelId,
        amountPaid: opts.amountPaid,
        token: opts.token,
        decimals: opts.decimals,
        txHash: opts.txHash,
        blockNumber: opts.blockNumber,
        expiresAt: opts.expiresAt,
      }),
    })
  } catch {
    // ignore — attribution is best-effort
  }
}
