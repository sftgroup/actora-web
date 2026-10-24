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
import { ERC20_ABI } from '@/abis/ERC20'

/** 链上 BillingPeriod 枚举 → 周期名（与 ERC8004SubscriptionManager 一致） */
const BILLING_PERIOD_NAMES = ['day', 'week', 'month', 'quarter', 'year'] as const
/** 合约 gracePeriod 默认值（3 天），到期后仍视为有效 */
const GRACE_PERIOD_SECONDS = BigInt(3 * 24 * 60 * 60)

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
  // SubscriptionManager + public client，否则会读空。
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
          // ERC8004SubscriptionManager：getUserSubscriptions 直接返回订阅结构体数组
          const rows = await pc.readContract({
            address: manager,
            abi: SUBSCRIPTION_MANAGER_ABI,
            functionName: 'getUserSubscriptions',
            args: [address]
          }) as unknown as Array<{
            subscriptionId: bigint; planId: bigint; agentId: bigint; subscriber: `0x${string}`
            status: number; planType: number; startDate: bigint; nextBillingDate: bigint; endDate: bigint
            currentPeriodUsage: bigint; totalUsage: bigint; totalPaid: bigint; paymentToken: `0x${string}`
          }>

          const subs: Subscription[] = []
          for (const d of rows) {
            if (!d || Number(d.subscriptionId) === 0) continue
            const status = Number(d.status)
            const nextBillingDate = BigInt(d.nextBillingDate?.toString() || '0')
            const endDate = BigInt(d.endDate?.toString() || '0')
            // 订阅结构体不含计费周期，需回读计划；读失败不阻塞列表（周期仅用于展示/续订反查）。
            const planId = BigInt(d.planId?.toString() || '0')
            let period = ''
            if (planId > BigInt(0)) {
              try {
                const plan = await pc.readContract({
                  address: manager,
                  abi: SUBSCRIPTION_MANAGER_ABI,
                  functionName: 'getPlan',
                  args: [planId]
                }) as { billingPeriod: number }
                period = BILLING_PERIOD_NAMES[Number(plan.billingPeriod)] ?? ''
              } catch { /* plan 读取失败：保持空周期 */ }
            }
            // 用量型（planType=1）没有到期概念；其余按下一计费日 + 宽限期判定。
            const isUsageBased = Number(d.planType) === 1
            subs.push({
              subscriptionId: BigInt(d.subscriptionId.toString()),
              planId,
              agentId: BigInt(d.agentId.toString()),
              subscriber: (typeof d.subscriber === 'string' && d.subscriber.startsWith('0x')) ? d.subscriber : ZERO_ADDRESS,
              status: status as SubscriptionStatus,
              startDate: BigInt(d.startDate?.toString() || '0'),
              nextBillingDate,
              endDate,
              currentUsage: BigInt(d.currentPeriodUsage?.toString() || '0'),
              totalPaid: BigInt(d.totalPaid?.toString() || '0'),
              createdAt: BigInt(0),
              period,
              payToken: (typeof d.paymentToken === 'string' && d.paymentToken.startsWith('0x')) ? d.paymentToken : ZERO_ADDRESS,
              chain: chainKey,
              isActive: status === SubscriptionStatus.Active && (isUsageBased || nextBillingDate + GRACE_PERIOD_SECONDS > now),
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

      // ERC8004SubscriptionManager getPlan：planId/agentId/name/description/planType/token/
      // subscriptionPrice/usagePrice/billingPeriod/maxUsage/totalUsageLimit/isActive/createdAt/platformFeePercentage
      const periodMap: Record<string, BillingPeriod> = { day: BillingPeriod.Daily, week: BillingPeriod.Weekly, month: BillingPeriod.Monthly, quarter: BillingPeriod.Quarterly, year: BillingPeriod.Yearly }
      const plan: SubscriptionPlan = {
        planId: BigInt(planData.planId?.toString() || '0'),
        agentId: BigInt(planData.agentId?.toString() || '0'),
        name: String(planData.name ?? ''),
        description: String(planData.description ?? ''),
        token: (planData.token as `0x${string}`) || ZERO_ADDRESS,
        price: BigInt(planData.subscriptionPrice?.toString() || '0'),
        billingPeriod: periodMap[BILLING_PERIOD_NAMES[Number(planData.billingPeriod)] ?? 'month'] ?? BillingPeriod.Monthly,
        maxUsage: BigInt(planData.maxUsage?.toString() || '0'),
        isActive: Boolean(planData.isActive),
        createdAt: BigInt(planData.createdAt?.toString() || '0')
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
      const d = await pc.readContract({
        address: CHAIN_CONTRACTS[chainKey].subscriptionManager,
        abi: SUBSCRIPTION_MANAGER_ABI,
        functionName: 'getSubscription',
        args: [BigInt(subscriptionId)]
      }) as { subscriptionId: bigint; status: number; planType: number; nextBillingDate: bigint }
      if (!d || Number(d.subscriptionId) === 0) return false
      const now = BigInt(Math.floor(Date.now() / 1000))
      const isUsageBased = Number(d.planType) === 1
      return Number(d.status) === SubscriptionStatus.Active &&
        (isUsageBased || BigInt(d.nextBillingDate.toString()) + GRACE_PERIOD_SECONDS > now)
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
        } else if (planDetails.price > BigInt(0)) {
          // ERC-20 计划：合约用 transferFrom 扣款，续费前需先 approve 到 SubscriptionManager
          const pc = publicForChain(chainKey)
          const smAddress = CHAIN_CONTRACTS[chainKey].subscriptionManager
          if (pc) {
            const allowance = await pc.readContract({
              address: planDetails.token, abi: ERC20_ABI, functionName: 'allowance',
              args: [address as `0x${string}`, smAddress],
            }) as bigint
            if (allowance < planDetails.price) {
              const approveHash = await writeContractAsync({
                address: planDetails.token, abi: ERC20_ABI, functionName: 'approve',
                args: [smAddress, planDetails.price],
                chainId: CHAIN_ID_BY_CHAIN[chainKey],
              })
              await pc.waitForTransactionReceipt({ hash: approveHash })
            }
          }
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
  }, [address, writeContractAsync, refetch, publicForChain])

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
