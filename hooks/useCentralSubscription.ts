// hooks/useCentralSubscription.ts — 中心化 Agent 周期订阅（x402，无感）
// 复用现有 x402 付费通道：按中心化计划价格（central_plans）发起原生代币周期
// 支付，POST /api/v1/payments 后由网关写入 fiat_subscriptions —— resolveAccess
// 无感放行，与链上订阅体验一致。
'use client'

import { useAccount, useWalletClient, usePublicClient } from 'wagmi'
import { useCallback } from 'react'
import { SubscriptionManager, SubscriptionPayments } from '@actora/sdk'
import { GATEWAY_URL } from '@/lib/gateway'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import { ONCHAIN_PERIODS } from '@/lib/billing-periods'

const SUBSCRIPTION_MANAGER_ADDRESS = (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ADDRESS || ZERO_ADDRESS) as `0x${string}`
const PERIODS = ONCHAIN_PERIODS
type Period = (typeof PERIODS)[number]

export function useCentralSubscription() {
  const { address } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()

  const subscribeX402 = useCallback(async (input: {
    agentId: number
    planId: number
    priceWei: bigint
    period?: string
  }): Promise<{ txHash: string; subscriptionId: number; creditedWei?: string }> => {
    if (!address) throw new Error('Wallet not connected')
    if (!walletClient || !publicClient) throw new Error('Wallet client not ready — reconnect your wallet')
    const sm = new SubscriptionManager({ contractAddress: SUBSCRIPTION_MANAGER_ADDRESS, publicClient, walletClient })
    const payments = new SubscriptionPayments({ gatewayUrl: GATEWAY_URL, subscriptionManager: sm, walletClient, chain: 'oxachain' })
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
    return { txHash: result.txHash, subscriptionId: result.subscriptionId, creditedWei: result.creditedWei }
  }, [address, walletClient, publicClient])

  return { subscribeX402 }
}
