// hooks/user/useUserSubscriptions.ts
// P5 拆分：本文件保留为「公开入口」——对外导出与行为完全不变，实现按职责拆到：
//   - ./subscription-types.ts           枚举 / 接口（纯类型真源）
//   - ./useSubscriptionDetail.ts        单条订阅详情 hook
//   - ./subscription-plan-resolver.ts   由链上订阅反查 planId
'use client'

import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect, useCallback } from 'react'
import i18n from '@/lib/i18n'
import { SUBSCRIPTION_MANAGER_ABI } from '@/abis/SubscriptionManager'
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import { GATEWAY_URL } from '@/lib/gateway'
import {
  CHAIN_CONTRACTS,
  CHAIN_ID_BY_CHAIN,
  DEFAULT_CHAIN_KEY,
  PUBLIC_CHAINS,
  parseSubscriptionChain,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'

import { BillingPeriod, SubscriptionPlan, SubscriptionStatus, type Subscription, type UseUserSubscriptionsReturn } from './subscription-types'

// 对外导出保持原样（原文件即这些符号的公开入口）
export { SubscriptionStatus, BillingPeriod } from './subscription-types'
export type { SubscriptionPlan, Subscription, UseUserSubscriptionsReturn } from './subscription-types'
export { useSubscriptionDetail } from './useSubscriptionDetail'
export { resolvePlanIdForSubscription } from './subscription-plan-resolver'

/**
 * 链下订阅台账（网关 `fiat_subscriptions`：Stripe 法币 + x402 周期）。
 * 中心化 Agent 订阅与所有法币订阅只记在这里，链上 SubscriptionManager 读不到，
 * 故需与链上订阅合并展示（见 useUserSubscriptions）。
 * 读失败（网关不可用 / 未连接）按空处理，不影响链上订阅展示。
 */
async function fetchOffchainSubscriptions(subscriber: `0x${string}`): Promise<Subscription[]> {
  try {
    const res = await fetch(`${GATEWAY_URL}/api/v1/fiat/subscriptions?subscriber=${subscriber}`)
    if (!res.ok) return []
    const data = await res.json() as { subscriptions?: Array<Record<string, any>> }
    const now = Math.floor(Date.now() / 1000)
    const toSec = (v: unknown): number => {
      if (!v) return 0
      const ms = new Date(String(v)).getTime()
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0
    }
    return (data.subscriptions ?? []).map((r): Subscription => {
      const expiresAt = toSec(r.expires_at)
      // 无到期时间视为不过期（周期订阅未回填时）；状态非 active 一律按失效处理。
      const active = r.status === 'active' && (expiresAt === 0 || expiresAt > now)
      return {
        subscriptionId: BigInt(r.id),
        planId: BigInt(r.plan_id ?? 0),
        agentId: BigInt(r.agent_id),
        subscriber,
        status: active ? SubscriptionStatus.Active : SubscriptionStatus.Expired,
        startDate: BigInt(toSec(r.starts_at)),
        nextBillingDate: BigInt(expiresAt),
        endDate: BigInt(expiresAt),
        currentUsage: BigInt(0), // 链下无用量计量，展示为 0
        totalPaid: BigInt(0),    // 链下金额是美分，不能与链上 wei 混算（金额另走 amountCents）
        createdAt: BigInt(0),
        period: String(r.period ?? ''),
        payToken: ZERO_ADDRESS,
        chain: DEFAULT_CHAIN_KEY,
        isActive: active,
        source: 'offchain',
        provider: r.provider === 'stripe' ? 'stripe' : 'x402',
        amountCents: r.amount_cents != null ? Number(r.amount_cents) : undefined,
        currency: r.currency != null ? String(r.currency) : undefined,
      }
    })
  } catch (err) {
    console.warn('获取链下订阅失败 (fiat/x402):', err)
    return []
  }
}

export function useUserSubscriptions(): UseUserSubscriptionsReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const queryClient = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const [error, setError] = useState<Error | null>(null)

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

  // 获取用户订阅：逐条对外链（BSC / Ethereum / Base）读各自的 SubscriptionManager。
  // OxaChain 是平台内部测试网、不在对外市场展示，故不再读取；用户订阅一律走对外链。
  // subscriptionId 只在链内唯一，读到的每条都标上 chain，供详情 / 续费按链路由。
  const {
    data: subscriptions,
    isLoading,
    isError,
    error: queryError,
    refetch
  } = useQuery({
    queryKey: ['userSubscriptions', address],
    queryFn: async (): Promise<Subscription[] | null> => {
      if (!address || !isConnected) {
        return null
      }

      const now = BigInt(Math.floor(Date.now() / 1000))
      const perChain = await Promise.all(PUBLIC_CHAINS.map(async (chainKey): Promise<Subscription[]> => {
        const pc = publicForChain(chainKey)
        if (!pc) return []
        const manager = CHAIN_CONTRACTS[chainKey].subscriptionManager
        try {
          // v3 合约：getUserSubscriptions 返回 uint256[]（订阅 ID 列表），详情走 getSubscriptionDetail
          const ids = await pc.readContract({
            address: manager,
            abi: SUBSCRIPTION_MANAGER_ABI,
            functionName: 'getUserSubscriptions',
            args: [address]
          }) as unknown as bigint[]

          const subs: Subscription[] = []
          for (const id of ids) {
            const d = await pc.readContract({
              address: manager,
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
              period: String(d.period ?? ''),
              payToken: (typeof d.payToken === 'string' && d.payToken.startsWith('0x')) ? d.payToken as `0x${string}` : ZERO_ADDRESS,
              chain: chainKey,
              isActive: status === SubscriptionStatus.Active && expiresAt + BigInt(3 * 24 * 60 * 60) > now,
            })
          }
          return subs
        } catch (err) {
          // 单链读失败（RPC 抖动 / 该链暂无订阅）不应让整个面板报错，跳过该链继续聚合。
          console.warn(`获取用户订阅失败 (chain=${chainKey}):`, err)
          return []
        }
      }))

      const onchain = perChain.flat()
      // 链下台账（中心化 Agent 订阅 / Stripe 法币 / x402 周期）链上读不到，需合并展示。
      const offchain = await fetchOffchainSubscriptions(address)
      return [...onchain, ...offchain]
    },
    enabled: !!address && isConnected,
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

  // 获取计划详情（chain 缺省默认对外链 BSC；多链订阅必须传其所在链）
  const getPlanDetails = useCallback(async (planId: number, chain: string = DEFAULT_CHAIN_KEY): Promise<SubscriptionPlan | null> => {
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

  // 检查订阅是否活跃（chain 缺省默认对外链 BSC；多链订阅必须传其所在链）
  const checkSubscriptionActive = useCallback(async (subscriptionId: number, chain: string = DEFAULT_CHAIN_KEY): Promise<boolean> => {
    const chainKey = parseSubscriptionChain(chain)
    const pc = publicForChain(chainKey)
    if (!pc || !address) {
      return false
    }

    try {
      // v3 无 isSubscriptionActive，改用 getSubscriptionDetail 读 status
      const d = await pc.readContract({
        address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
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
  }, [publicForChain, address])

  // 处理支付（续费）。chain 缺省默认对外链 BSC；多链订阅必须传其所在链，否则会用错误的
  // SubscriptionManager 地址去调（必然失败），且 writeContract 的 chainId 也会指错链。
  const processPayment = useCallback(async (
    subscriptionId: number,
    planDetails?: SubscriptionPlan,
    chain: string = DEFAULT_CHAIN_KEY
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

  // 取消订阅。chain 缺省默认对外链 BSC；多链订阅必须传其所在链（同 processPayment 的理由）。
  const cancelSubscription = useCallback(async (subscriptionId: number, chain: string = DEFAULT_CHAIN_KEY): Promise<`0x${string}` | undefined> => {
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
