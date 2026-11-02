// hooks/useCentralSubscription.ts — 中心化 Agent 周期订阅（x402，无感）
// 复用现有 x402 付费通道：按中心化计划价格（central_plans）发起原生代币周期
// 支付，POST /api/v1/payments 后由网关写入 fiat_subscriptions —— resolveAccess
// 无感放行，与链上订阅体验一致。
'use client'

import { useAccount, useChainId, useWalletClient, usePublicClient } from 'wagmi'
import { useCallback } from 'react'
import { SubscriptionManager, SubscriptionPayments } from '@actora/sdk'
import { GATEWAY_URL } from '@/lib/gateway'
import { CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN, publicChainFromChainId } from '@/lib/contract-addresses'
import { ONCHAIN_PERIODS } from '@/lib/billing-periods'
import { reportChannelAttribution } from '@/lib/channel-attribution'

const PERIODS = ONCHAIN_PERIODS
type Period = (typeof PERIODS)[number]

export function useCentralSubscription() {
  const { address } = useAccount()
  // 订阅落在用户当前钱包所在链（BSC / Ethereum / Base）：付款、托管地址与
  // 网关校验链必须一致，不能像以前那样固定 BSC。
  const chainKey = publicChainFromChainId(useChainId())
  const chainId = chainKey ? CHAIN_ID_BY_CHAIN[chainKey] : undefined
  const { data: walletClient } = useWalletClient({ chainId })
  const publicClient = usePublicClient({ chainId })

  const subscribeX402 = useCallback(async (input: {
    agentId: number
    planId: number
    priceWei: bigint
    period?: string
  }): Promise<{ txHash: string; subscriptionId: number; creditedWei?: string }> => {
    if (!address) throw new Error('Wallet not connected')
    if (!chainKey) throw new Error('Unsupported network — switch to BSC / Ethereum / Base')
    if (!walletClient || !publicClient) throw new Error('Wallet client not ready — reconnect your wallet')
    const sm = new SubscriptionManager({
      contractAddress: CHAIN_CONTRACTS[chainKey].subscriptionManager,
      publicClient,
      walletClient,
    })
    const payments = new SubscriptionPayments({ gatewayUrl: GATEWAY_URL, subscriptionManager: sm, walletClient, chain: chainKey })
    const period = (PERIODS as readonly string[]).includes(input.period ?? 'month')
      ? (input.period as Period)
      : 'month'
    const result = await payments.pay({
      method: 'x402',
      subscriber: address,
      agentId: input.agentId,
      planId: input.planId,
      period,
      priceWei: input.priceWei,
    })
    if (result.method !== 'x402') throw new Error('Unexpected payment rail result')
    // 渠道归因（?ref=）：与链上订阅同口径（金额 + txHash），best-effort 不阻塞支付。
    void reportChannelAttribution({
      subscriber: address,
      agentId: input.agentId,
      planId: input.planId,
      amountPaid: input.priceWei.toString(),
      txHash: result.txHash,
    })
    return { txHash: result.txHash, subscriptionId: result.subscriptionId, creditedWei: result.creditedWei }
  }, [address, chainKey, walletClient, publicClient])

  return { subscribeX402 }
}
