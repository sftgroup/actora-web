// hooks/user/subscription-utils.ts
// P5 拆分：useUserSubscriptions.ts 的地址解析与合约原始数据转换（纯工具，无副作用）。
import { ZERO_ADDRESS } from '@/components/agent/hooks/contract-address'
import { Subscription, SubscriptionStatus } from './subscription-types'

// 环境变量验证
export const getSubscriptionManagerAddress = (): `0x${string}` => {
  const address = process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ADDRESS
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    console.error('Invalid subscription manager address:', address)
    return ZERO_ADDRESS
  }
  return address as `0x${string}`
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
