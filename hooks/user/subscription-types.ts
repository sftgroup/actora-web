// hooks/user/subscription-types.ts
// P5 拆分：useUserSubscriptions.ts 的类型真源（纯类型/枚举，无副作用）。
// 对外导出仍由 hooks/user/useUserSubscriptions.ts 作为公开入口 re-export。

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
  /**
   * v3 `getSubscriptionDetail` 直读字段。订阅所在链不落库，`getSubscriptionDetail` 也无法回推
   * planId（结构体无该字段），故 period/amountPaid 是「反查计划」的唯一依据（见
   * resolvePlanIdForSubscription），payToken 则是计价币展示（token 精度）的来源。
   */
  period?: string
  payToken?: `0x${string}`
  chain?: string
  isActive?: boolean // 计算字段，基于状态和时间
  /**
   * 记录来源：'onchain' 链上 SubscriptionManager（缺省）；'offchain' 网关链下台账
   * （fiat_subscriptions：Stripe 法币 / x402 周期）。链下订阅只存在于网关，
   * 链上 getSubscriptionDetail 读不到 —— 中心化 Agent 订阅与法币订阅都在这里。
   */
  source?: 'onchain' | 'offchain'
  /** 链下支付渠道（仅 source='offchain'） */
  provider?: 'stripe' | 'x402'
  /** 链下实付金额（美分）与币种；链上订阅用 payToken + totalPaid(wei) 计价 */
  amountCents?: number
  currency?: string
}

export interface UseUserSubscriptionsReturn {
  subscriptions: Subscription[] | null
  isLoading: boolean
  isError: boolean
  error: Error | null
  refetch: () => void
  /**
   * 链缺省为默认对外链（BSC）；多链订阅必须传其所在链，否则会打到默认链的同号订阅上。
   * 用户订阅一律走对外链（BSC / Ethereum / Base），OxaChain 不再是对外订阅链。
   */
  processPayment: (subscriptionId: number, planDetails?: SubscriptionPlan, chain?: string) => Promise<`0x${string}` | undefined>
  /** chain 缺省默认对外链（BSC）；多链订阅必须传其所在链 */
  cancelSubscription: (subscriptionId: number, chain?: string) => Promise<`0x${string}` | undefined>
  checkSubscriptionActive: (subscriptionId: number, chain?: string) => Promise<boolean>
  getPlanDetails: (planId: number, chain?: string) => Promise<SubscriptionPlan | null>
}
