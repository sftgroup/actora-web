// abis/SubscriptionManager.ts — ERC8004SubscriptionManager ABI (canonical)
//
// Single source of truth for the current on-chain SubscriptionManager.
// All consumers MUST import from here instead of defining inline ABIs.
//
// 与旧版 SubscriptionManager 的差异（见 contracts/src/erc8004-extensions/SubscriptionManager.sol）：
//   - 订阅时即时分账，无托管 / 无 releaseFunds / 无试用期
//   - createPlan 10 参数（name/description/planType/usagePrice/billingPeriod/…）
//   - getSubscription(uint256) 返回 16 字段结构体；getUserSubscriptions 返回结构体数组
//   - 状态枚举 0=Active,1=Cancelled,2=Expired,3=PaymentFailed,4=Suspended

/** getPlan 返回的 SubscriptionPlan 结构体字段（顺序与合约一致） */
const PLAN_COMPONENTS = [
  { name: 'planId', type: 'uint256' },
  { name: 'agentId', type: 'uint256' },
  { name: 'name', type: 'string' },
  { name: 'description', type: 'string' },
  { name: 'planType', type: 'uint8' },
  { name: 'token', type: 'address' },
  { name: 'subscriptionPrice', type: 'uint256' },
  { name: 'usagePrice', type: 'uint256' },
  { name: 'billingPeriod', type: 'uint8' },
  { name: 'maxUsage', type: 'uint256' },
  { name: 'totalUsageLimit', type: 'uint256' },
  { name: 'isActive', type: 'bool' },
  { name: 'createdAt', type: 'uint256' },
  { name: 'platformFeePercentage', type: 'uint256' },
] as const

/** getSubscription 返回的 Subscription 结构体字段（顺序与合约一致） */
const SUBSCRIPTION_COMPONENTS = [
  { name: 'subscriptionId', type: 'uint256' },
  { name: 'planId', type: 'uint256' },
  { name: 'agentId', type: 'uint256' },
  { name: 'subscriber', type: 'address' },
  { name: 'status', type: 'uint8' },
  { name: 'planType', type: 'uint8' },
  { name: 'startDate', type: 'uint256' },
  { name: 'nextBillingDate', type: 'uint256' },
  { name: 'endDate', type: 'uint256' },
  { name: 'currentPeriodUsage', type: 'uint256' },
  { name: 'totalUsage', type: 'uint256' },
  { name: 'remainingUsage', type: 'uint256' },
  { name: 'totalPaid', type: 'uint256' },
  { name: 'createdAt', type: 'uint256' },
  { name: 'lastPaymentDate', type: 'uint256' },
  { name: 'paymentToken', type: 'address' },
] as const

export const SUBSCRIPTION_MANAGER_ABI = [
  { name: 'defaultPlatformFee', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'uint256' }] },
  { name: 'priceOracle', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
  { name: 'identityRegistry', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
  { name: 'createPlan', type: 'function', stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'name', type: 'string' },
      { name: 'description', type: 'string' },
      { name: 'planType', type: 'uint8' },
      { name: 'token', type: 'address' },
      { name: 'subscriptionPrice', type: 'uint256' },
      { name: 'usagePrice', type: 'uint256' },
      { name: 'billingPeriod', type: 'uint8' },
      { name: 'maxUsage', type: 'uint256' },
      { name: 'totalUsageLimit', type: 'uint256' },
    ],
    outputs: [{ name: 'planId', type: 'uint256' }] },
  { name: 'getPlan', type: 'function', stateMutability: 'view', inputs: [{ name: 'planId', type: 'uint256' }],
    outputs: [{ name: '', type: 'tuple', components: PLAN_COMPONENTS }] },
  { name: 'subscribe', type: 'function', stateMutability: 'payable', inputs: [{ name: 'planId', type: 'uint256' }], outputs: [{ name: 'subscriptionId', type: 'uint256' }] },
  { name: 'processPayment', type: 'function', stateMutability: 'payable', inputs: [{ name: 'subscriptionId', type: 'uint256' }], outputs: [] },
  { name: 'cancelSubscription', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'subscriptionId', type: 'uint256' }], outputs: [] },
  { name: 'getSubscription', type: 'function', stateMutability: 'view', inputs: [{ name: 'subscriptionId', type: 'uint256' }],
    outputs: [{ name: '', type: 'tuple', components: SUBSCRIPTION_COMPONENTS }] },
  { name: 'hasActiveSubscription', type: 'function', stateMutability: 'view',
    inputs: [{ name: 'subscriber', type: 'address' }, { name: 'agentId', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }] },
  { name: 'getUserSubscriptions', type: 'function', stateMutability: 'view',
    inputs: [{ name: 'user', type: 'address' }],
    outputs: [{ name: '', type: 'tuple[]', components: SUBSCRIPTION_COMPONENTS }] },
] as const

/** TokenPriceOracle：SubscriptionManager 用它校验计划计价币是否在白名单 */
export const PRICE_ORACLE_ABI = [
  { name: 'isTokenSupported', type: 'function', stateMutability: 'view',
    inputs: [{ name: 'token', type: 'address' }], outputs: [{ name: '', type: 'bool' }] },
] as const
