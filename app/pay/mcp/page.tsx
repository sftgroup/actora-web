// app/pay/mcp/page.tsx — 普通 MCP 客户端的引导支付页
// ---------------------------------------------------------------------------
// Claude Desktop / Cursor 等客户端不理解 HTTP 402。调用平台自营 Agent（负 ID）
// 时若没有可用套餐，MCP 返回 error=platform_plan_required + paymentPageUrl；
// 用户在本页购买平台月套餐，成功后领取一次性 API Key，并填进 MCP 客户端配置。
//
// 两条支付轨：
//   · 银行卡（Stripe）：邮箱 + Checkout，成功页 /claim?session_id=… 领取；
//   · 链上支付：复用 components/payments/ChainPlanPay —— 已连钱包时弹框直付并
//     自动核销，未连钱包时给二维码 + 收款地址 + txHash 核销。
// Stripe 未配置时（rails.fiat.enabled=false）银行卡页签置灰，默认停在链上支付。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CreditCard, KeyRound, Loader2, Sparkles, Wallet } from 'lucide-react'
import { useAccount } from 'wagmi'
import { Header } from '@/components/layout/Header'
import { ChainPlanPay, accountPackAdapter, accountPlanAdapter, emailPackAdapter, emailPlanAdapter } from '@/components/payments/ChainPlanPay'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'

interface Plan {
  id: string
  name: string
  slug: string
  price_monthly: string | number
  currency: string
  quota_daily?: number | string
  quota_monthly?: number | string
}

interface PackSku {
  sku: string
  kind: 'tokens' | 'x402_settle'
  units: string
  priceUsdCents: number
  priceUsd: string
}

type Rail = 'card' | 'chain'
/** 月套餐，或两类额度包。 */
type Product = 'plan' | 'x402_settle' | 'tokens'

export default function McpPayPage() {
  const { t } = useTranslation()
  const [plans, setPlans] = useState<Plan[]>([])
  const [packs, setPacks] = useState<PackSku[]>([])
  const [product, setProduct] = useState<Product>('plan')
  const [planId, setPlanId] = useState('')
  const [sku, setSku] = useState('')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [canceled, setCanceled] = useState(false)
  const [rail, setRail] = useState<Rail>('card')
  const [fiatEnabled, setFiatEnabled] = useState(true)
  const [busyCard, setBusyCard] = useState(false)

  useEffect(() => {
    setCanceled(new URLSearchParams(window.location.search).get('canceled') === '1')
    let cancelled = false
    Promise.all([
      fetch(`${GATEWAY_URL}/api/v1/payments/stripe/plans`).then((r) => r.json()),
      fetch(`${GATEWAY_URL}/api/v1/payments/info`).then((r) => r.json()).catch(() => ({})),
      fetch(`${GATEWAY_URL}/api/v1/packs`).then((r) => r.json()).catch(() => ({})),
    ])
      .then(([plansData, infoData, packsData]) => {
        if (cancelled) return
        const paid = ((plansData?.plans ?? []) as Plan[]).filter((p) => Number(p.price_monthly) > 0)
        setPlans(paid)
        setPlanId(paid[0]?.id ?? '')
        setPacks(((packsData?.packs ?? []) as PackSku[]).filter((p) => Number(p.priceUsdCents) > 0))
        const fiat = infoData?.rails?.fiat?.enabled === true
        setFiatEnabled(fiat)
        if (!fiat) setRail('chain')
      })
      .catch(() => { if (!cancelled) setError(t('mcpPay.error')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [t])

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const selectedPlan = plans.find((p) => p.id === planId)
  const packOptions = useMemo(
    () => (product === 'plan' ? [] : packs.filter((p) => p.kind === product)),
    [packs, product],
  )
  const selectedPack = packOptions.find((p) => p.sku === sku)
  const { address, isConnected } = useAccount()
  const { accessToken: walletToken } = useGatewayAuth(GATEWAY_URL)

  // 切换商品类型时，默认选中该类型的第一档
  useEffect(() => {
    if (product === 'plan') return
    setSku((current) => (packOptions.some((p) => p.sku === current) ? current : packOptions[0]?.sku ?? ''))
  }, [product, packOptions])

  const itemKey = product === 'plan' ? planId : sku
  const priceUsd = product === 'plan'
    ? Number(selectedPlan?.price_monthly ?? 0)
    : (selectedPack?.priceUsdCents ?? 0) / 100
  /** 已连钱包 → 直接绑定当前租户（免邮箱）；未连钱包 → 邮箱租户 + 一次性领取码。 */
  const adapter = useMemo(() => {
    if (product === 'plan') {
      return isConnected && walletToken
        ? accountPlanAdapter(walletToken, planId)
        : emailPlanAdapter(email, planId)
    }
    return isConnected && walletToken
      ? accountPackAdapter(walletToken, sku)
      : emailPackAdapter(email, sku)
  }, [product, isConnected, walletToken, email, planId, sku])
  const canOrder = (isConnected ? !!walletToken : validEmail) && !!itemKey
  const packsOnly = product !== 'plan'

  const submitCard = async () => {
    setBusyCard(true)
    setError(null)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/stripe/tenant-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), tenantPlanId: planId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('mcpPay.error'))
      window.location.href = String(data.url ?? '')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mcpPay.error'))
      setBusyCard(false)
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <Header />
      <main className="max-w-xl mx-auto px-6 py-16">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-accent-cyan/10 flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-6 h-6 text-accent-cyan" />
          </div>
          <h1 className="heading-lg mb-2">{t('mcpPay.title')}</h1>
          <p className="body text-text-secondary">{t('mcpPay.subtitle')}</p>
        </div>

        <div className="glass-card p-5 mb-5 space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="flex items-start gap-3">
              <span className="w-5 h-5 rounded-full bg-accent-cyan/10 text-accent-cyan text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                {n}
              </span>
              <p className="text-xs text-text-secondary">{t(`mcpPay.step${n}`)}</p>
            </div>
          ))}
        </div>

        {canceled && (
          <div className="mb-4 p-3 rounded-xl bg-amber-400/5 border border-amber-400/10 text-sm text-amber-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {t('mcpPay.canceled')}
          </div>
        )}

        <div className="glass-card p-6 space-y-5">
          {/* 支付方式页签 */}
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
              <label className="text-sm font-medium" htmlFor="mcp-pay-email">{t('mcpPay.email')}</label>
              <input
                id="mcp-pay-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('mcpPay.emailPlaceholder')}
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
            <div className="text-sm font-medium">{t('mcpPay.productTitle')}</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['plan', 'productPlan'],
                ['x402_settle', 'productSettlePack'],
                ['tokens', 'productTokenPack'],
              ] as const).map(([value, key]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setProduct(value)
                    setError(null)
                    if (value !== 'plan') setRail('chain')
                  }}
                  className={`py-2 rounded-lg text-xs border transition-colors ${
                    product === value
                      ? 'border-accent-cyan/40 bg-accent-cyan/5 text-text-primary'
                      : 'border-white/10 text-text-muted hover:text-text-secondary'
                  }`}
                >
                  {t(`mcpPay.${key}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">
              {product === 'plan' ? t('mcpPay.plan') : t('mcpPay.productTitle')}
            </div>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <Loader2 className="w-4 h-4 animate-spin" /> {t('mcpPay.loading')}
              </div>
            ) : product === 'plan' ? (
              plans.length === 0 ? (
                <p className="text-sm text-text-muted">{t('mcpPay.noPlans')}</p>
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
                          name="mcp-plan"
                          value={p.id}
                          checked={planId === p.id}
                          onChange={() => setPlanId(p.id)}
                          className="accent-cyan-400"
                        />
                        <span className="text-sm font-medium">{p.name}</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-sm text-text-secondary">
                          ${Number(p.price_monthly).toFixed(2).replace(/\.?0+$/, '')}/{t('mcpPay.month')}
                        </span>
                        {p.quota_daily ? (
                          <span className="block text-[11px] text-text-muted">
                            {t('mcpPay.quota', { n: Number(p.quota_daily).toLocaleString() })}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  ))}
                </div>
              )
            ) : packOptions.length === 0 ? (
              <p className="text-sm text-text-muted">{t('mcpPay.packNoItems')}</p>
            ) : (
              <div className="space-y-2">
                {packOptions.map((p) => (
                  <label
                    key={p.sku}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      sku === p.sku ? 'border-accent-cyan/40 bg-accent-cyan/5' : 'border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="mcp-pack"
                        value={p.sku}
                        checked={sku === p.sku}
                        onChange={() => setSku(p.sku)}
                        className="accent-cyan-400"
                      />
                      <span className="text-sm font-medium">
                        {p.kind === 'x402_settle'
                          ? t('mcpPay.packUnits', { n: Number(p.units).toLocaleString() })
                          : t('mcpPay.packTokens', { n: Number(p.units).toLocaleString() })}
                      </span>
                    </span>
                    <span className="text-sm text-text-secondary">${p.priceUsd}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {rail === 'card' && (
            <>
              {packsOnly && (
                <p className="text-xs text-amber-400 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('mcpPay.packCardHint')}
                </p>
              )}
              {!fiatEnabled && !packsOnly && (
                <p className="text-xs text-amber-400 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('mcpPay.fiatDisabled')}
                </p>
              )}
              <button
                onClick={submitCard}
                disabled={!fiatEnabled || packsOnly || busyCard || !validEmail || !planId}
                className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {busyCard ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {busyCard ? t('mcpPay.submitting') : t('mcpPay.submit')}
              </button>
            </>
          )}

          {rail === 'chain' && (
            <ChainPlanPay
              adapter={adapter}
              itemKey={itemKey}
              priceUsd={priceUsd}
              canOrder={canOrder}
            />
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}

          <p className="text-xs text-text-muted flex items-start gap-2">
            <KeyRound className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('mcpPay.hint')}
          </p>
        </div>

        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Link href="/docs/mcp" className="text-accent-cyan hover:underline">{t('mcpPay.docs')}</Link>
          <Link href="/plans" className="text-text-muted hover:underline">{t('mcpPay.otherPlans')}</Link>
        </div>
      </main>
    </div>
  )
}
