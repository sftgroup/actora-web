// components/agent/dashboard/subscription-utils.ts
// R7 拆分：SubscriptionManager 的类型、常量与纯函数（供主组件与子组件引用）
import { type SubscriptionPlan, BillingPeriod } from '../hooks/useSubscription'
import { KNOWN_TOKEN_META } from '@/lib/wagmi/config'
import i18n from '@/lib/i18n'

export interface PlanFormData {
  name: string
  description: string
  price: number
  billingPeriod: BillingPeriod
  token: string
  maxUsage: number
}

export interface ValidationResult {
  isValid: boolean
  message: string
}

export const BILLING_PERIODS = [
  { value: BillingPeriod.Daily, label: 'subscriptionUtils.daily', days: 1 },
  { value: BillingPeriod.Weekly, label: 'subscriptionUtils.weekly', days: 7 },
  { value: BillingPeriod.Monthly, label: 'subscriptionUtils.monthly', days: 30 },
  // Quarterly intentionally omitted — the on-chain contract only supports
  // day/week/month/year (see BILLING_PERIOD_TO_ONCHAIN).
  { value: BillingPeriod.Yearly, label: 'subscriptionUtils.yearly', days: 365 }
]

export const TOKENS = Object.entries(KNOWN_TOKEN_META).map(([value, meta]) => ({
  value, label: meta.symbol, decimals: meta.decimals,
}))

export const validateForm = (formData: PlanFormData): ValidationResult => {
  if (!formData.name.trim()) {
    return { isValid: false, message: i18n.t('subscriptionUtils.nameRequired') }
  }

  if (!formData.description.trim()) {
    return { isValid: false, message: i18n.t('subscriptionUtils.descriptionRequired') }
  }

  if (formData.price <= 0) {
    return { isValid: false, message: i18n.t('subscriptionUtils.pricePositive') }
  }

  if (formData.maxUsage <= 0) {
    return { isValid: false, message: i18n.t('subscriptionUtils.maxUsagePositive') }
  }

  return { isValid: true, message: '' }
}

export const formatPrice = (price: bigint, tokenAddress: string): string => {
  const tokenConfig = TOKENS.find(t => t.value === tokenAddress)
  const decimals = tokenConfig?.decimals || 18
  const formattedPrice = Number(price) / Math.pow(10, decimals)
  const symbol = tokenConfig?.label || 'OXA'
  return `${formattedPrice.toFixed(4)} ${symbol}`
}

export const getBillingPeriodLabel = (billingPeriod: BillingPeriod): string => {
  const period = BILLING_PERIODS.find(p => p.value === billingPeriod)
  return period ? i18n.t(period.label) : i18n.t('subscriptionUtils.periodDays', { count: billingPeriod })
}

// v2 plans carry the on-chain period string ('day'/'week'/'month'/'year');
// fall back to the v1 BillingPeriod label when it is absent.
const PERIOD_LABELS: Record<string, string> = { day: 'subscriptionUtils.daily', week: 'subscriptionUtils.weekly', month: 'subscriptionUtils.monthly', year: 'subscriptionUtils.yearly' }
export const getPeriodLabel = (period?: string, fallback?: BillingPeriod): string => {
  if (period && PERIOD_LABELS[period]) return i18n.t(PERIOD_LABELS[period])
  return getBillingPeriodLabel(fallback ?? BillingPeriod.Monthly)
}

export const getTokenSymbol = (tokenAddress: string): string => {
  const token = TOKENS.find(t => t.value === tokenAddress)
  return token ? token.label : i18n.t('subscriptionUtils.unknown')
}

export const formatTimestamp = (timestamp: bigint): string => {
  return new Date(Number(timestamp) * 1000).toLocaleDateString('zh-CN')
}

// 停用状态以链上 plan.active 为准（v2 计划无 maxUsage 字段）
export const isPlanDeactivated = (plan: SubscriptionPlan): boolean => {
  return plan.active === false
}
