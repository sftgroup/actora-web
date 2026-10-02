// hooks/user/useSubscriptionDetail.ts
// P5 拆分：单条订阅详情（链上 getSubscriptionDetail 直读）。
// 对外仍由 hooks/user/useUserSubscriptions.ts re-export，import 路径不变。
'use client'

import { useAccount, usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { SUBSCRIPTION_MANAGER_ABI } from '@/abis/SubscriptionManager'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import { CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN, DEFAULT_CHAIN_KEY, parseSubscriptionChain } from '@/lib/contract-addresses'
import { Subscription, SubscriptionStatus } from './subscription-types'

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
        // v3 合约：getSubscriptionDetail(uint256) 返回订阅详情 struct
        const d = await publicClient.readContract({
          address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
          abi: SUBSCRIPTION_MANAGER_ABI,
          functionName: 'getSubscriptionDetail',
          args: [BigInt(subscriptionId)]
        }) as any

        if (!d || Number(d.subscriptionId) === 0) {
          return null
        }

        const status = Number(d.status)
        const expiresAt = BigInt(d.expiresAt?.toString() || '0')
        const now = BigInt(Math.floor(Date.now() / 1000))
        return {
          subscriptionId: BigInt(d.subscriptionId.toString()),
          // v3 结构体无 planId（subscribe(planId) 未落库）—— 由 period/amountPaid 反查，见
          // resolvePlanIdForSubscription；此处先置 0，调用方反查成功后填充。
          planId: BigInt(0),
          agentId: BigInt(d.agentId.toString()),
          subscriber: (typeof d.subscriber === 'string' && d.subscriber.startsWith('0x')) ? d.subscriber as `0x${string}` : ZERO_ADDRESS,
          status: status as SubscriptionStatus,
          startDate: BigInt(d.startedAt?.toString() || '0'),
          nextBillingDate: expiresAt,
          endDate: expiresAt,
          currentUsage: BigInt(d.amountPaid?.toString() || '0'),
          totalPaid: BigInt(d.amountPaid?.toString() || '0'),
          createdAt: BigInt(0),
          period: String(d.period ?? ''),
          payToken: (typeof d.payToken === 'string' && d.payToken.startsWith('0x')) ? d.payToken as `0x${string}` : ZERO_ADDRESS,
          chain: chainKey,
          isActive: status === SubscriptionStatus.Active && expiresAt + BigInt(3 * 24 * 60 * 60) > now,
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
