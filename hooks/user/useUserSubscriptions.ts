// hooks/user/useUserSubscriptions.ts
// P5 拆分：本文件保留为「公开入口」——对外导出与行为完全不变，实现按职责拆到：
//   - ./subscription-types.ts           枚举 / 接口（纯类型真源）
//   - ./subscription-utils.ts           地址解析、合约原始数据转换
//   - ./useSubscriptionDetail.ts        单条订阅详情 hook
//   - ./subscription-plan-resolver.ts   由链上订阅反查 planId
'use client'

import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect, useCallback } from 'react'
import i18n from '@/lib/i18n'
import { SUBSCRIPTION_MANAGER_ABI } from '@/abis/SubscriptionManager'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import {
  CHAIN_CONTRACTS,
  CHAIN_ID_BY_CHAIN,
  parseSubscriptionChain,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'

import { BillingPeriod, SubscriptionPlan, SubscriptionStatus, type Subscription, type UseUserSubscriptionsReturn } from './subscription-types'
import { getSubscriptionManagerAddress } from './subscription-utils'

// 对外导出保持原样（原文件即这些符号的公开入口）
export { SubscriptionStatus, BillingPeriod } from './subscription-types'
export type { SubscriptionPlan, Subscription, UseUserSubscriptionsReturn } from './subscription-types'
export { useSubscriptionDetail } from './useSubscriptionDetail'
export { resolvePlanIdForSubscription } from './subscription-plan-resolver'

export function useUserSubscriptions(): UseUserSubscriptionsReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const [error, setError] = useState<Error | null>(null)

  const subscriptionManagerAddress = getSubscriptionManagerAddress()

  // 多链读：稳定币计价计划只在 BSC / Ethereum / Base 登记白名单，读计划必须走对应链的
  // SubscriptionManager + public client，否则会拿 OxaChain 地址在别的链上读（必然读空）。
  const publicClientBsc = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.bsc })
  const publicClientEth = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.ethereum })
  const publicClientBase = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.base })
  const publicForChain = useCallback((chain: SubscriptionChainKey) => {
    switch (chain) {
      case 'bsc': return publicClientBsc
      case 'ethereum': return publicClientEth
      case 'base': return publicClientBase
      default: return publicClient
    }
  }, [publicClient, publicClientBsc, publicClientEth, publicClientBase])

  // 获取用户订阅
  const {
    data: subscriptions,
    isLoading,
    isError,
    error: queryError,
    refetch
  } = useQuery({
    queryKey: ['userSubscriptions', address],
    queryFn: async (): Promise<Subscription[] | null> => {
      if (!address || !publicClient || !isConnected) {
        return null
      }

      try {
        // v3 合约：getUserSubscriptions 返回 uint256[]（订阅 ID 列表），详情走 getSubscriptionDetail
        const ids = await publicClient.readContract({
          address: subscriptionManagerAddress,
          abi: SUBSCRIPTION_MANAGER_ABI,
          functionName: 'getUserSubscriptions',
          args: [address]
        }) as unknown as bigint[]

        const subs: Subscription[] = []
        const now = BigInt(Math.floor(Date.now() / 1000))
        for (const id of ids) {
          const d = await publicClient.readContract({
            address: subscriptionManagerAddress,
            abi: SUBSCRIPTION_MANAGER_ABI,
            functionName: 'getSubscriptionDetail',
            args: [id]
          }) as any
          if (!d || Number(d.subscriptionId) === 0 || Number(d.agentId) === 0) continue
          const status = Number(d.status)
          const expiresAt = BigInt(d.expiresAt?.toString() || '0')
          const startedAt = BigInt(d.startedAt?.toString() || '0')
          subs.push({
            subscriptionId: BigInt(d.subscriptionId.toString()),
            planId: BigInt(0), // v3 无 planId（按 agent+period 订阅）
            agentId: BigInt(d.agentId.toString()),
            subscriber: (typeof d.subscriber === 'string' && d.subscriber.startsWith('0x')) ? d.subscriber as `0x${string}` : ZERO_ADDRESS,
            status: status as SubscriptionStatus,
            startDate: startedAt,
            nextBillingDate: expiresAt,
            endDate: expiresAt,
            currentUsage: BigInt(d.amountPaid?.toString() || '0'),
            totalPaid: BigInt(d.amountPaid?.toString() || '0'),
            createdAt: BigInt(0),
            isActive: status === SubscriptionStatus.Active && expiresAt + BigInt(3 * 24 * 60 * 60) > now,
          })
        }
        const transformedData = subs
        return transformedData
      } catch (err) {
        console.error('❌ 获取用户订阅失败:', err)

        // 检查是否是合约不存在或方法不存在
        const errorMessage = err instanceof Error ? err.message : 'Unknown error'
        if (errorMessage.includes('execution reverted') || errorMessage.includes('Contract method not found')) {
          const friendlyError = new Error(i18n.t('subscriptionErrors.contractUnavailable'))
          setError(friendlyError)
          throw friendlyError
        }

        const friendlyError = new Error(
          err instanceof Error
            ? i18n.t('subscriptionErrors.fetchFailed', { message: err.message })
            : i18n.t('subscriptionErrors.cannotConnect')
        )
        setError(friendlyError)
        throw friendlyError
      }
    },
    enabled: !!address && !!publicClient && isConnected,
    staleTime: 2 * 60 * 1000, // 2分钟
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  })

  // 错误处理
  useEffect(() => {
    if (queryError) {
      setError(queryError as Error)
    }
  }, [queryError])

  // 获取计划详情（chain 缺省 oxachain；读 token 计价计划必须传其所在链）
  const getPlanDetails = useCallback(async (planId: number, chain: string = 'oxachain'): Promise<SubscriptionPlan | null> => {
    const chainKey = parseSubscriptionChain(chain)
    const pc = publicForChain(chainKey)
    if (!pc) {
      return null
    }

    try {
      const planData = await pc.readContract({
        address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'getPlan',
        args: [BigInt(planId)]
      }) as any

      if (!planData || Number(planData.planId) === 0) {
        return null
      }

      // v3 getPlan 返回: planId/agentId/creator/price/period(string)/active/payToken/trialDays
      const periodMap: Record<string, BillingPeriod> = { day: BillingPeriod.Daily, week: BillingPeriod.Weekly, month: BillingPeriod.Monthly, quarter: BillingPeriod.Quarterly, year: BillingPeriod.Yearly }
      const plan: SubscriptionPlan = {
        planId: BigInt(planData.planId?.toString() || '0'),
        agentId: BigInt(planData.agentId?.toString() || '0'),
        name: planData.period || '',
        description: '',
        token: (planData.payToken as `0x${string}`) || ZERO_ADDRESS,
        price: BigInt(planData.price?.toString() || '0'),
        billingPeriod: periodMap[String(planData.period || 'month')] ?? BillingPeriod.Monthly,
        maxUsage: BigInt(0),
        isActive: Boolean(planData.active),
        createdAt: BigInt(0)
      }

      return plan
    } catch (err) {
      console.error('获取计划详情失败:', err)
      return null
    }
  }, [publicForChain])

  // 检查订阅是否活跃
  const checkSubscriptionActive = useCallback(async (subscriptionId: number): Promise<boolean> => {
    if (!publicClient || !address) {
      return false
    }

    try {
      // v3 无 isSubscriptionActive，改用 getSubscriptionDetail 读 status
      const d = await publicClient.readContract({
        address: subscriptionManagerAddress,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'getSubscriptionDetail',
        args: [BigInt(subscriptionId)]
      }) as any
      if (!d || Number(d.subscriptionId) === 0) return false
      const now = BigInt(Math.floor(Date.now() / 1000))
      return Number(d.status) === SubscriptionStatus.Active && BigInt(d.expiresAt.toString()) + BigInt(3 * 24 * 60 * 60) > now
    } catch (err) {
      console.error('检查订阅活跃状态失败:', err)
      return false
    }
  }, [publicClient, address])

  // 处理支付（续费）。chain 缺省 oxachain；多链订阅必须传其所在链，否则会用 OxaChain 的
  // SubscriptionManager 地址去调（必然失败），且 writeContract 的 chainId 也会指错链。
  const processPayment = useCallback(async (
    subscriptionId: number,
    planDetails?: SubscriptionPlan,
    chain: string = 'oxachain'
  ): Promise<`0x${string}` | undefined> => {
    if (!address) {
      throw new Error(i18n.t('subscriptionErrors.connectWallet'))
    }

    const chainKey = parseSubscriptionChain(chain)

    try {
      setError(null)

      // 修复：正确构建 writeContract 参数
      const contractConfig: any = {
        address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'processPayment',
        args: [BigInt(subscriptionId)],
        chainId: CHAIN_ID_BY_CHAIN[chainKey],
      }

      // 如果提供了计划详情且使用原生代币支付，添加 value 参数
      if (planDetails) {
        // 如果代币地址是零地址，表示使用原生代币（ETH）
        if (planDetails.token === ZERO_ADDRESS) {
          contractConfig.value = planDetails.price
        }
      }

      const hash = await writeContractAsync(contractConfig)

      // 等待交易确认后刷新数据
      setTimeout(() => {
        refetch()
      }, 5000)

      return hash
    } catch (err) {
      console.error('❌ 处理支付失败:', err)
      const error = err instanceof Error ? err : new Error(i18n.t('subscriptionErrors.paymentFailed'))
      setError(error)
      return undefined
    }
  }, [address, writeContractAsync, refetch])

  // 取消订阅。chain 缺省 oxachain；多链订阅必须传其所在链（同 processPayment 的理由）。
  const cancelSubscription = useCallback(async (subscriptionId: number, chain: string = 'oxachain'): Promise<`0x${string}` | undefined> => {
    if (!address) {
      throw new Error(i18n.t('subscriptionErrors.connectWallet'))
    }

    const chainKey = parseSubscriptionChain(chain)

    try {
      setError(null)

      const hash = await writeContractAsync({
        address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'cancelSubscription',
        args: [BigInt(subscriptionId)],
        chainId: CHAIN_ID_BY_CHAIN[chainKey],
      })

      // 等待交易确认后刷新数据
      setTimeout(() => {
        refetch()
      }, 5000)

      return hash
    } catch (err) {
      console.error('❌ 取消订阅失败:', err)
      const error = err instanceof Error ? err : new Error(i18n.t('subscriptionErrors.cancelFailed'))
      setError(error)
      return undefined
    }
  }, [address, writeContractAsync, refetch])

  return {
    subscriptions: subscriptions || null,
    isLoading,
    isError,
    error,
    refetch,
    processPayment,
    cancelSubscription,
    checkSubscriptionActive,
    getPlanDetails
  }
}

export function useActiveSubscriptions() {
  const { subscriptions, isLoading, isError, error } = useUserSubscriptions()

  const activeSubscriptions = subscriptions?.filter(sub =>
    sub.isActive === true
  ) || []

  return {
    activeSubscriptions,
    isLoading,
    isError,
    error
  }
}
