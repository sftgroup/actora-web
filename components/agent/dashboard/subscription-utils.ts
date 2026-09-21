// components/agent/dashboard/subscription-utils.ts
// R7 拆分：SubscriptionManager 的类型、常量与纯函数（供主组件与子组件引用）
import { type SubscriptionPlan, BillingPeriod } from '../hooks/useSubscription'
import { formatUnits } from 'viem'
import {
  PAY_TOKEN_META,
  NATIVE_SYMBOL,
  ZERO_ADDRESS,
  resolvePayTokenMeta,
  type PayTokenMeta,
} from '@/lib/contract-addresses'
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

/**
 * 按 (链, 计价币地址) 解析代币元数据，口径统一复用 resolvePayTokenMeta：
 * 零地址 / 空 / 'native' = 该链原生币（符号取自 NATIVE_SYMBOL，跨链不再一律 OXA），
 * 其余地址在该链白名单稳定币里解析；未识别地址返回 null（不按原生币精度硬猜）。
 */
export function resolveTokenMeta(tokenAddress: string | null | undefined, chain: string): PayTokenMeta | null {
  return resolvePayTokenMeta(tokenAddress, chain)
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

export const formatPrice = (price: bigint, tokenAddress: string | null | undefined, chain: string): string => {
  const meta = resolveTokenMeta(tokenAddress, chain)
  // viem formatUnits 做 BigInt 精确换算（Number(price)/10^decimals 在 >2^53 wei 时会丢精度）
  const formattedPrice = formatUnits(price, meta?.decimals ?? 18)
  const symbol = meta?.symbol ?? i18n.t('subscriptionUtils.unknown')
  return `${formattedPrice} ${symbol}`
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

export const getTokenSymbol = (tokenAddress: string | null | undefined, chain: string): string => {
  const meta = resolveTokenMeta(tokenAddress, chain)
  return meta ? meta.symbol : i18n.t('subscriptionUtils.unknown')
}

export { formatTimestampDate as formatTimestamp } from '@/lib/format'

// 停用状态以链上 plan.active 为准（v2 计划无 maxUsage 字段）
export const isPlanDeactivated = (plan: SubscriptionPlan): boolean => {
  return plan.active === false
}
