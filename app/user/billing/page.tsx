// app/user/billing/page.tsx — C-end Billing (R19.4 / G7 / D6-D7):
// current platform plan + daily usage progress bar + upgrade purchase entry.
// Uses the same wallet→Gateway JWT path (intent='user') and the shared
// PlanPickerCard (x402, plus Stripe when the gateway reports rails.fiat.enabled).
'use client'

import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import Link from 'next/link'
import { useWalletClient } from 'wagmi'
import { ArrowRight, CreditCard, Loader2, ShieldAlert, Sparkles, Wallet } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { PlanPickerCard } from '@/components/billing/PlanPickerCard'
import { KeyManageCard } from '@/components/billing/KeyManageCard'
import { X402WalletCard } from '@/components/billing/X402WalletCard'
import { X402QuotaCard } from '@/components/billing/X402QuotaCard'
import { X402PayeeCard } from '@/components/billing/X402PayeeCard'
import { UsageStatsCard } from '@/components/billing/UsageStatsCard'
import { usePartnerGatewayAuth } from '@/hooks/usePartnerGatewayAuth'
import { WalletConnect } from '@/components/wallet/WalletConnect'

export default function UserBillingPage() {
  const { t } = useTranslation()
  const { isConnected, isLoading, error, context, refreshContext } = usePartnerGatewayAuth({ intent: 'user' })
  const { data: walletClient } = useWalletClient()
  const [showPlans, setShowPlans] = useState(false)

  const plan = context?.plan ?? null
  const usage = context?.usageToday ?? { total_tokens: 0, total_tool_calls: 0 }
  const pct = plan && plan.quota_daily > 0
    ? Math.min(100, Math.round((plan.quota_used / plan.quota_daily) * 100))
    : 0

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="heading-md">{t('userBilling.title')}</h1>
            <p className="body text-text-secondary">{t('userBilling.subtitle')}</p>
          </div>
          <WalletConnect />
        </div>

        {!isConnected && (
          <div className="glass-card p-8 rounded-2xl text-center space-y-4">
            <Wallet className="w-8 h-8 text-accent-cyan mx-auto" />
            <div className="font-semibold">{t('userBilling.connectTitle')}</div>
            <p className="text-sm text-text-muted">{t('userBilling.connectDesc')}</p>
          </div>
        )}

        {isConnected && isLoading && (
          <div className="text-center py-16 text-text-muted flex flex-col items-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-accent-purple" />
            <span className="text-sm">{t('userBilling.loadingPlan')}</span>
          </div>
        )}

        {isConnected && !isLoading && error && !context && (
          <div className="glass-card p-6 rounded-2xl text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
            <div className="font-semibold">{t('userBilling.loadError')}</div>
            <p className="text-sm text-text-muted">{error}</p>
          </div>
        )}

        {isConnected && !isLoading && context && (
          <div className="space-y-5">
            {/* Current plan */}
            <div className="glass-card p-6 rounded-2xl space-y-4">
              {!plan ? (
                <div className="rounded-2xl border border-yellow-500/20 bg-yellow-500/5 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-yellow-300 font-semibold">
                    <Sparkles className="w-5 h-5" /> {t('userBilling.noPlan')}
                  </div>
                  <p className="text-sm text-text-muted">
                    {t('userBilling.noPlanDesc')}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs text-text-muted uppercase tracking-wider">{t('userBilling.planLabel')}</div>
                      <div className="font-semibold text-lg">{plan.name}</div>
                    </div>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-accent-purple/15 text-accent-purple border border-accent-purple/20">
                      {t('userBilling.platformModels', { count: plan.platform_models?.length ?? 0 })}
                    </span>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-text-muted mb-1.5">
                      <span>{t('userBilling.dailyTokenUsage')}</span>
                      <span className="font-mono text-text-primary">
                        {plan.quota_used.toLocaleString()} / {plan.quota_daily.toLocaleString()} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-400' : pct >= 70 ? 'bg-yellow-400' : 'bg-accent-cyan'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-xl bg-white/5 p-3">
                      <div className="font-mono text-sm text-text-primary">{plan.rate_limit_rpm}</div>
                      <div className="text-[11px] text-text-muted mt-0.5">{t('userBilling.rpm')}</div>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <div className="font-mono text-sm text-text-primary">{plan.max_concurrent}</div>
                      <div className="text-[11px] text-text-muted mt-0.5">{t('userBilling.concurrent')}</div>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <div className="font-mono text-sm text-text-primary">{usage.total_tool_calls}</div>
                      <div className="text-[11px] text-text-muted mt-0.5">{t('userBilling.toolCalls')}</div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Upgrade / manage */}
            <div className="glass-card p-6 rounded-2xl space-y-4">
              <button
                onClick={() => setShowPlans(v => !v)}
                className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                {showPlans ? t('userBilling.hidePlans') : (plan ? t('userBilling.manageUpgrade') : t('userBilling.choosePlan'))}
                <ArrowRight className="w-4 h-4" />
              </button>
              {showPlans && (
                <PlanPickerCard
                  accessToken={context.accessToken}
                  subscriber={context.tenant.wallet_address as `0x${string}`}
                  walletClient={walletClient}
                  onPurchased={refreshContext}
                />
              )}
              <p className="text-xs text-text-muted">
                {t('userBilling.paymentsNote')}{' '}
                <Link href="/user/subscriptions" className="text-accent-cyan hover:underline">{t('userBilling.subscriptionsPage')}</Link>.
              </p>
            </div>

            {/* 原 /b 控制台并入主流程：API Key 轮换 / x402 收款信息 / 用量统计 */}
            <KeyManageCard accessToken={context.accessToken} />
            <X402WalletCard accessToken={context.accessToken} />
            <X402PayeeCard accessToken={context.accessToken} />
            <X402QuotaCard accessToken={context.accessToken} />
            <UsageStatsCard accessToken={context.accessToken} />
          </div>
        )}
      </div>
    </AppLayout>
  )
}
