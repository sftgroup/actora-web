// hooks/user/useUserSubscriptions.ts
'use client'

import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect, useCallback } from 'react'
import i18n from '@/lib/i18n'
import { SUBSCRIPTION_MANAGER_ABI } from '@/abis/SubscriptionManager'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'

// 环境变量验证
const getSubscriptionManagerAddress = (): `0x${string}` => {
  const address = process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ADDRESS
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    console.error('Invalid subscription manager address:', address)
    return ZERO_ADDRESS
  }
  return address as `0x${string}`
}

// 订阅状态枚举 - 与合约匹配
export enum SubscriptionStatus {
  Active = 0,
  Cancelled = 1,
  Expired = 2,
  PaymentFailed = 3
}

// 计费周期枚举 - 与合约匹配
export enum BillingPeriod {
  Daily = 0,
  Weekly = 1,
  Monthly = 2,
  Quarterly = 3,
  Yearly = 4
}

export interface SubscriptionPlan {
  planId: bigint
  agentId: bigint
  name: string
  description: string
  token: `0x${string}`
  price: bigint
  billingPeriod: BillingPeriod
  maxUsage: bigint
  isActive: boolean
  createdAt: bigint
}

export interface Subscription {
  subscriptionId: bigint
  planId: bigint
  agentId: bigint
  subscriber: `0x${string}`
  status: SubscriptionStatus
  startDate: bigint
  nextBillingDate: bigint
  endDate: bigint
  currentUsage: bigint
  totalPaid: bigint
  createdAt: bigint
  isActive?: boolean // 计算字段，基于状态和时间
}

export interface UseUserSubscriptionsReturn {
  subscriptions: Subscription[] | null
  isLoading: boolean
  isError: boolean
  error: Error | null
  refetch: () => void
  processPayment: (subscriptionId: number, planDetails?: SubscriptionPlan) => Promise<`0x${string}` | undefined>
  cancelSubscription: (subscriptionId: number) => Promise<`0x${string}` | undefined>
  checkSubscriptionActive: (subscriptionId: number) => Promise<boolean>
  getPlanDetails: (planId: number) => Promise<SubscriptionPlan | null>
}

// 数据转换辅助函数 - 处理合约返回的原始数据
const transformSubscriptionData = (rawData: any[]): Subscription[] => {
  if (!rawData || !Array.isArray(rawData)) {
    return []
  }

  const now = BigInt(Math.floor(Date.now() / 1000))

  return rawData.map((item: any) => {
    try {
      const subscriptionId = BigInt(item.subscriptionId?.toString() || '0')
      const planId = BigInt(item.planId?.toString() || '0')
      const agentId = BigInt(item.agentId?.toString() || '0')
      
      // 确保 subscriber 是有效的 0x${string} 类型
      let subscriber: `0x${string}`
      if (item.subscriber && typeof item.subscriber === 'string' && item.subscriber.startsWith('0x')) {
        subscriber = item.subscriber as `0x${string}`
      } else {
        subscriber = ZERO_ADDRESS
      }
      
      const status = Number(item.status) as SubscriptionStatus
      const startDate = BigInt(item.startDate?.toString() || '0')
      const nextBillingDate = BigInt(item.nextBillingDate?.toString() || '0')
      const endDate = BigInt(item.endDate?.toString() || '0')
      const currentUsage = BigInt(item.currentUsage?.toString() || '0')
      const totalPaid = BigInt(item.totalPaid?.toString() || '0')
      const createdAt = BigInt(item.createdAt?.toString() || '0')

      // 计算 isActive 状态 - 根据合约逻辑
      const isActive = 
        status === SubscriptionStatus.Active && 
        nextBillingDate + BigInt(3 * 24 * 60 * 60) > now // 3天宽限期

      const subscription: Subscription = {
        subscriptionId,
        planId,
        agentId,
        subscriber,
        status,
        startDate,
        nextBillingDate,
        endDate,
        currentUsage,
        totalPaid,
        createdAt,
        isActive
      }

      return subscription
    } catch (error) {
      console.warn('Failed to transform subscription data:', error)
      // 返回一个默认的无效订阅，确保类型正确
      const defaultSubscription: Subscription = {
        subscriptionId: BigInt(0),
        planId: BigInt(0),
        agentId: BigInt(0),
        subscriber: ZERO_ADDRESS,
        status: SubscriptionStatus.Expired,
        startDate: BigInt(0),
        nextBillingDate: BigInt(0),
        endDate: BigInt(0),
        currentUsage: BigInt(0),
        totalPaid: BigInt(0),
        createdAt: BigInt(0),
        isActive: false
      }
      return defaultSubscription
    }
  }).filter(sub => Number(sub.subscriptionId) > 0) // 过滤掉无效订阅
}

export function useUserSubscriptions(): UseUserSubscriptionsReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const [error, setError] = useState<Error | null>(null)

  const subscriptionManagerAddress = getSubscriptionManagerAddress()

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

  // 获取计划详情
  const getPlanDetails = useCallback(async (planId: number): Promise<SubscriptionPlan | null> => {
    if (!publicClient) {
      return null
    }

    try {
      const planData = await publicClient.readContract({
        address: subscriptionManagerAddress,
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
  }, [publicClient])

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

  // 处理支付（续费）
  const processPayment = useCallback(async (
    subscriptionId: number, 
    planDetails?: SubscriptionPlan
  ): Promise<`0x${string}` | undefined> => {
    if (!address) {
      throw new Error(i18n.t('subscriptionErrors.connectWallet'))
    }

    try {
      setError(null)

      // 修复：正确构建 writeContract 参数
      const contractConfig: any = {
        address: subscriptionManagerAddress,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'processPayment',
        args: [BigInt(subscriptionId)],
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

  // 取消订阅
  const cancelSubscription = useCallback(async (subscriptionId: number): Promise<`0x${string}` | undefined> => {
    if (!address) {
      throw new Error(i18n.t('subscriptionErrors.connectWallet'))
    }

    try {
      setError(null)
      
      const hash = await writeContractAsync({
        address: subscriptionManagerAddress,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'cancelSubscription',
        args: [BigInt(subscriptionId)]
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

// 获取单个订阅详情的Hook
export function useSubscriptionDetail(subscriptionId: number) {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()

  return useQuery({
    queryKey: ['subscriptionDetail', subscriptionId, address],
    queryFn: async (): Promise<Subscription | null> => {
      if (!subscriptionId || !publicClient || !address) {
        return null
      }

      try {
        // v3 合约：getSubscriptionDetail(uint256) 返回订阅详情 struct
        const d = await publicClient.readContract({
          address: getSubscriptionManagerAddress(),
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
          planId: BigInt(0), // v3 无 planId
          agentId: BigInt(d.agentId.toString()),
          subscriber: (typeof d.subscriber === 'string' && d.subscriber.startsWith('0x')) ? d.subscriber as `0x${string}` : ZERO_ADDRESS,
          status: status as SubscriptionStatus,
          startDate: BigInt(d.startedAt?.toString() || '0'),
          nextBillingDate: expiresAt,
          endDate: expiresAt,
          currentUsage: BigInt(d.amountPaid?.toString() || '0'),
          totalPaid: BigInt(d.amountPaid?.toString() || '0'),
          createdAt: BigInt(0),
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
