// app/plans/page.tsx — 购买平台套餐（银行卡 / 链上稳定币）
// ---------------------------------------------------------------------------
// 不强制登录：
//   · 银行卡：Stripe Checkout 成功后跳转 /claim?session_id=...，一次性展示 API Key；
//   · 链上（未连钱包）：复用 ChainPlanPay，给二维码 + 收款地址 + txHash 核销，
//     核销成功后回到 /claim 领取 API Key；
//   · 链上（已连钱包）：免邮箱，订单直接绑定当前钱包租户，钱包弹框直付并自动核销。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CreditCard, Loader2, Wallet } from 'lucide-react'
import { useAccount } from 'wagmi'
import { AppLayout } from '@/components/layout/AppLayout'
import { ChainPlanPay, accountPlanAdapter, emailPlanAdapter } from '@/components/payments/ChainPlanPay'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'

interface Plan {
  id: string
  name: string
  slug: string
  price_monthly: string | number
  currency: string
}

type Rail = 'card' | 'chain'

export default function PlansPage() {
  const { t } = useTranslation()
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState('')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [canceled, setCanceled] = useState(false)
  const [rail, setRail] = useState<Rail>('card')
  const [fiatEnabled, setFiatEnabled] = useState(false)

  useEffect(() => {
    setCanceled(new URLSearchParams(window.location.search).get('canceled') === '1')
    let cancelled = false
    Promise.all([
      fetch(`${GATEWAY_URL}/api/v1/payments/stripe/plans`).then((r) => r.json()),
      fetch(`${GATEWAY_URL}/api/v1/payments/info`).then((r) => r.json()).catch(() => ({})),
    ])
      .then(([plansData, infoData]) => {
        if (cancelled) return
        const paid = ((plansData?.plans ?? []) as Plan[]).filter((p) => Number(p.price_monthly) > 0)
        setPlans(paid)
        setPlanId(paid[0]?.id ?? '')
        // Stripe 未配置时银行卡不可用，默认停在链上支付
        const fiat = infoData?.rails?.fiat?.enabled === true
        setFiatEnabled(fiat)
        if (!fiat) setRail('chain')
      })
      .catch(() => { if (!cancelled) setError(t('walletlessPlans.error')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [t])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/stripe/tenant-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), tenantPlanId: planId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('walletlessPlans.error'))
      window.location.href = String(data.url ?? '')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('walletlessPlans.error'))
      setBusy(false)
    }
  }

  const canSubmit = !busy && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !!planId
  const { address, isConnected } = useAccount()
  const { accessToken: walletToken } = useGatewayAuth(GATEWAY_URL)
  /** 已连钱包 → 直接绑定当前租户（免邮箱）；未连钱包 → 邮箱租户 + 一次性领取码。 */
  const adapter = useMemo(
    () => (isConnected && walletToken ? accountPlanAdapter(walletToken, planId) : emailPlanAdapter(email, planId)),
    [isConnected, walletToken, email, planId],
  )
  const selectedPlan = plans.find((p) => p.id === planId)
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const canOrder = isConnected ? !!walletToken : validEmail

  return (
    <AppLayout>
      <div className="max-w-xl mx-auto py-12">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-accent-purple/10 flex items-center justify-center mx-auto mb-4">
            <CreditCard className="w-6 h-6 text-accent-purple" />
          </div>
          <h1 className="heading-lg mb-2">{t('walletlessPlans.title')}</h1>
          <p className="body text-text-secondary">{t('walletlessPlans.subtitle')}</p>
        </div>

        {canceled && (
          <div className="mb-4 p-3 rounded-xl bg-amber-400/5 border border-amber-400/10 text-sm text-amber-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {t('walletlessPlans.canceled')}
          </div>
        )}

        <div className="glass-card p-6 space-y-5">
          {/* 支付方式页签：银行卡 / 链上稳定币 */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/5">
            <button
              type="button"
              onClick={() => { setRail('card'); setError(null) }}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm transition-colors ${
                rail === 'card' ? 'bg-white/10 text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              <CreditCard className="w-4 h-4" /> {t('mcpPay.tabCard')}
            </button>
            <button
              type="button"
              onClick={() => { setRail('chain'); setError(null) }}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm transition-colors ${
                rail === 'chain' ? 'bg-white/10 text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              <Wallet className="w-4 h-4" /> {t('mcpPay.tabChain')}
            </button>
          </div>

          {(rail === 'card' || !isConnected) && (
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="claim-email">{t('walletlessPlans.email')}</label>
              <input
                id="claim-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('walletlessPlans.emailPlaceholder')}
                className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
                autoComplete="email"
              />
            </div>
          )}

          {rail === 'chain' && isConnected && (
            <p className="text-xs text-text-muted">
              {t('mcpPay.walletBound', { address: `${address?.slice(0, 6)}…${address?.slice(-4)}` })}
            </p>
          )}

          <div className="space-y-2">
            <div className="text-sm font-medium">{t('walletlessPlans.plan')}</div>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <Loader2 className="w-4 h-4 animate-spin" /> {t('walletlessPlans.loading')}
              </div>
            ) : plans.length === 0 ? (
              <p className="text-sm text-text-muted">{t('walletlessPlans.noPlans')}</p>
            ) : (
              <div className="space-y-2">
                {plans.map((p) => (
                  <label
                    key={p.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      planId === p.id ? 'border-accent-cyan/40 bg-accent-cyan/5' : 'border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="plan"
                        value={p.id}
                        checked={planId === p.id}
                        onChange={() => setPlanId(p.id)}
                        className="accent-cyan-400"
                      />
                      <span className="text-sm font-medium">{p.name}</span>
                    </span>
                    <span className="text-sm text-text-secondary">
                      ${Number(p.price_monthly).toFixed(2).replace(/\.?0+$/, '')}/{t('walletlessPlans.month')}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}

          {rail === 'card' ? (
            <>
              {!fiatEnabled && (
                <p className="text-xs text-amber-400 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('mcpPay.fiatDisabled')}
                </p>
              )}
              <button
                onClick={submit}
                disabled={!fiatEnabled || !canSubmit}
                className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {busy ? t('walletlessPlans.submitting') : t('walletlessPlans.submit')}
              </button>
            </>
          ) : (
            <ChainPlanPay
              adapter={adapter}
              itemKey={planId}
              priceUsd={Number(selectedPlan?.price_monthly ?? 0)}
              canOrder={canOrder && !!planId}
            />
          )}

          <p className="text-xs text-text-muted">{t('walletlessPlans.hint')}</p>
        </div>

        <div className="mt-6 text-center">
          <Link href="/start" className="text-sm text-accent-cyan hover:underline">
            {t('walletlessPlans.haveWallet')}
          </Link>
        </div>
      </div>
    </AppLayout>
  )
}
