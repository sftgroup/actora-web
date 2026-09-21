// ---------------------------------------------------------------------------
// Actora — 计费周期唯一来源
// ---------------------------------------------------------------------------
// 链上 `_periodToSeconds` 只识别 day/week/month/year（见
// components/agent/hooks/useSubscription.ts 的 BILLING_PERIOD_TO_ONCHAIN）。
// ---------------------------------------------------------------------------

export const ONCHAIN_PERIODS = ['day', 'week', 'month', 'year'] as const
export type BillingPeriod = (typeof ONCHAIN_PERIODS)[number]
