// hooks/user/useSubscriptionDetail.ts
// P5 拆分：单条订阅详情（链上 getSubscription 直读）。
// 对外仍由 hooks/user/useUserSubscriptions.ts re-export，import 路径不变。
'use client'

import { useAccount, usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { SUBSCRIPTION_MANAGER_ABI } from '@/abis/SubscriptionManager'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import { CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN, DEFAULT_CHAIN_KEY, parseSubscriptionChain } from '@/lib/contract-addresses'
import { Subscription, SubscriptionStatus } from './subscription-types'

/** 链上 BillingPeriod 枚举 → 周期名（与 ERC8004SubscriptionManager 一致） */
const BILLING_PERIOD_NAMES = ['day', 'week', 'month', 'quarter', 'year'] as const
/** 合约 gracePeriod 默认值（3 天），到期后仍视为有效 */
const GRACE_PERIOD_SECONDS = BigInt(3 * 24 * 60 * 60)

// 获取单个订阅详情的Hook（chain 缺省默认对外链 BSC；多链订阅必须传其所在链）
export function useSubscriptionDetail(subscriptionId: number, chain: string = DEFAULT_CHAIN_KEY) {
  const { address, isConnected } = useAccount()
  const chainKey = parseSubscriptionChain(chain)
  const publicClient = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN[chainKey] })

  return useQuery({
    queryKey: ['subscriptionDetail', chainKey, subscriptionId, address],
    queryFn: async (): Promise<Subscription | null> => {
      if (!subscriptionId || !publicClient || !address) {
        return null
      }

      try {
        // ERC8004SubscriptionManager：getSubscription(uint256) 返回 16 字段订阅结构体
        const d = await publicClient.readContract({
          address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
          abi: SUBSCRIPTION_MANAGER_ABI,
          functionName: 'getSubscription',
          args: [BigInt(subscriptionId)]
        })

        if (!d || Number(d.subscriptionId) === 0) {
          return null
        }

        // 订阅结构体不含计费周期，回读计划取 billingPeriod（读失败不影响其余字段）。
        let period = ''
        if (Number(d.planId) > 0) {
          try {
            const plan = await publicClient.readContract({
              address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
              abi: SUBSCRIPTION_MANAGER_ABI,
              functionName: 'getPlan',
              args: [d.planId]
            })
            period = BILLING_PERIOD_NAMES[Number(plan.billingPeriod)] ?? ''
          } catch { /* plan 读取失败：保持空周期 */ }
        }

        const status = Number(d.status)
        const nextBillingDate = BigInt(d.nextBillingDate.toString())
        const now = BigInt(Math.floor(Date.now() / 1000))
        const isUsageBased = Number(d.planType) === 1
        return {
          subscriptionId: BigInt(d.subscriptionId.toString()),
          planId: BigInt(d.planId.toString()),
          agentId: BigInt(d.agentId.toString()),
          subscriber: (typeof d.subscriber === 'string' && d.subscriber.startsWith('0x')) ? d.subscriber : ZERO_ADDRESS,
          status: status as SubscriptionStatus,
          startDate: BigInt(d.startDate.toString()),
          nextBillingDate,
          endDate: BigInt(d.endDate.toString()),
          currentUsage: BigInt(d.currentPeriodUsage.toString()),
          totalPaid: BigInt(d.totalPaid.toString()),
          createdAt: BigInt(d.createdAt.toString()),
          period,
          payToken: (typeof d.paymentToken === 'string' && d.paymentToken.startsWith('0x')) ? d.paymentToken : ZERO_ADDRESS,
          chain: chainKey,
          isActive: status === SubscriptionStatus.Active && (isUsageBased || nextBillingDate + GRACE_PERIOD_SECONDS > now),
        }
      } catch (err) {
        console.error('获取订阅详情失败:', err)
        throw err
      }
    },
    enabled: !!subscriptionId && !!publicClient && !!address && isConnected,
    staleTime: 2 * 60 * 1000,
    retry: 1,
  })
}
