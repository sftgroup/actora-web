// components/agent/dashboard/subscription-utils.ts
// R7 拆分：SubscriptionManager 的类型、常量与纯函数（供主组件与子组件引用）
import { type SubscriptionPlan, BillingPeriod } from '../hooks/useSubscription'
import { PAY_TOKEN_META, NATIVE_SYMBOL, ZERO_ADDRESS } from '@/lib/contract-addresses'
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

/** 计划创建表单里可选的计价币种（链 → 原生币 + 白名单稳定币 USDT/USDC） */
export interface TokenOption { value: string; label: string; decimals: number }

export const getTokensForChain = (chain: string): TokenOption[] => {
  const native: TokenOption = { value: ZERO_ADDRESS, label: NATIVE_SYMBOL[chain] || 'OXA', decimals: 18 }
  const stablecoins: TokenOption[] = Object.values(PAY_TOKEN_META[chain] || {}).map(meta => ({
    value: meta.address, label: meta.symbol, decimals: meta.decimals,
  }))
  return [native, ...stablecoins]
}

/** 按地址解析代币（跨链扫描白名单稳定币；ZERO_ADDRESS = 原生币）。返回 null 表示未识别 */
export function resolveTokenMeta(tokenAddress: string): { symbol: string; decimals: number } | null {
  if (!tokenAddress || tokenAddress === ZERO_ADDRESS) return { symbol: 'OXA', decimals: 18 }
  for (const tokens of Object.values(PAY_TOKEN_META)) {
    for (const meta of Object.values(tokens)) {
      if (meta.address.toLowerCase() === tokenAddress.toLowerCase()) {
        return { symbol: meta.symbol, decimals: meta.decimals }
      }
    }
  }
  return null
}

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
  const meta = resolveTokenMeta(tokenAddress)
  const decimals = meta?.decimals || 18
  const formattedPrice = Number(price) / Math.pow(10, decimals)
  const symbol = meta?.symbol || 'OXA'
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
  const meta = resolveTokenMeta(tokenAddress)
  return meta ? meta.symbol : i18n.t('subscriptionUtils.unknown')
}

export const formatTimestamp = (timestamp: bigint): string => {
  return new Date(Number(timestamp) * 1000).toLocaleDateString('zh-CN')
}

// 停用状态以链上 plan.active 为准（v2 计划无 maxUsage 字段）
export const isPlanDeactivated = (plan: SubscriptionPlan): boolean => {
  return plan.active === false
}
