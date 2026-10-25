// app/user/subscriptions/[subscriptionId]/page.tsx — Subscription Detail (Glassmorphism Dark)
// Multi-rail renewal: chain (wallet) / fiat (Stripe card) / x402 (native-token period payment).
'use client'

import { useTranslation } from 'react-i18next'
import { useState, useEffect } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount, useChainId, useSwitchChain, useWalletClient, usePublicClient } from 'wagmi'
import { formatUnits } from 'viem'
import { Loader2, AlertCircle, CheckCircle, Clock, CreditCard, ArrowLeft, Brain, Wallet, Zap } from 'lucide-react'
import Link from 'next/link'
import { SubscriptionManager, SubscriptionPayments } from '@actora/sdk'
import { GATEWAY_URL } from '@/lib/gateway'
import {
  CHAIN_CONTRACTS,
  CHAIN_ID_BY_CHAIN,
  parseSubscriptionChain,
  resolvePayTokenMeta,
} from '@/lib/contract-addresses'
import { AutoRenewCard } from '@/components/user/AutoRenewCard'
import { ONCHAIN_PERIODS } from '@/lib/billing-periods'
import { fetchFiatAvailable } from '@/lib/payment-rails'
import {
  useSubscriptionDetail,
  useUserSubscriptions,
  resolvePlanIdForSubscription,
} from '@/hooks/user/useUserSubscriptions'
import { useAgentDetail } from '@/hooks/aimarket/useAgentRegistry'

type PayMethod = 'chain' | 'fiat' | 'x402'
type Period = 'day' | 'week' | 'month' | 'year'
const PERIODS: readonly string[] = ONCHAIN_PERIODS
const resolvePeriod = (p: string): Period => (PERIODS.includes(p) ? (p as Period) : 'month')

export default function SubscriptionDetailPage() {
  const params = useParams()
  const { isConnected, address } = useAccount()
  const subscriptionId = Number(params.subscriptionId)

  // Note: useSubscriptionDetail from ERC8004 is preserved, we mount via dynamic import
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  if (!mounted) return <AppLayout><div className="flex items-center justify-center py-32"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div></AppLayout>

  return (
    <AppLayout>
      <SubscriptionContent subscriptionId={subscriptionId} isConnected={isConnected} address={address} />
    </AppLayout>
  )
}

function SubscriptionContent({ subscriptionId, isConnected, address }: { subscriptionId: number; isConnected: boolean; address?: `0x${string}` }) {
  const { t } = useTranslation()
  const searchParams = useSearchParams()
  // 多链：?chain=bsc → 详情 / 续费 / 自动续订都按订阅所在链路由。
  // subscriptionId 与 planId 都只在链内唯一，不带链会串到别的链的同号对象上。
  const chain = parseSubscriptionChain(searchParams?.get('chain'))
  const chainId = CHAIN_ID_BY_CHAIN[chain]
  // 这三个写操作（续费 / 取消 / 读计划）是 useUserSubscriptions() 的返回值，不在模块顶层
  // —— 早前用 require() 解构模块顶层导出会恒为 undefined，续费 / 取消按钮必崩。
  const { processPayment, cancelSubscription, getPlanDetails } = useUserSubscriptions()
  const { data: walletClient } = useWalletClient()
  const activeChainId = useChainId()
  const { switchChainAsync } = useSwitchChain()
  // 按订阅所在链读链上数据（计划 / 详情 / 续费）；用默认链的 client 读别链必然读空
  const publicClient = usePublicClient({ chainId })

  // 写操作（续费 / 取消）前先切到订阅所在链：钱包停在其它链时向该链合约签名会被 provider 拒绝
  const ensureChain = async () => { if (activeChainId !== chainId) await switchChainAsync({ chainId }) }

  // hook 必须无条件调用（rules-of-hooks）；无条件传值由 hook 内部兜底
  // （useSubscriptionDetail 对 falsy subscriptionId 返回 null，useAgentDetail 对 agentId===0 关停查询）。
  const { data: subscription, isLoading, refetch } = useSubscriptionDetail(subscriptionId, chain)
  const { data: agent } = useAgentDetail(subscription ? Number(subscription.agentId) : 0)

  const [payMethod, setPayMethod] = useState<PayMethod>('chain')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [message, setMessage] = useState('')
  const [planPriceWei, setPlanPriceWei] = useState('')
  const [planPeriod, setPlanPeriod] = useState(2) // BillingPeriod: 0 Daily … 4 Yearly
  // v3 `Subscription` 结构体无 planId（`subscribe(planId)` 未落库），由链上 (period, amountPaid)
  // 在该 agent 的计划集合里反查派生。派生失败（计划已下架 / 索引未同步）就置 null，
  // 续费与自动续订入口都不渲染 —— 不能拿 planId=0 去猜。
  const [planId, setPlanId] = useState<number | null>(null)
  // fiat（Stripe 卡支付）是否已在网关开通：未开通则置灰入口并提示「未开通」，
  // 不再让用户走到 checkout 才拿到 503（探测失败按未开通处理，见 lib/payment-rails）。
  const [fiatAvailable, setFiatAvailable] = useState(false)

  useEffect(() => {
    let alive = true
    fetchFiatAvailable().then((ok) => { if (alive) setFiatAvailable(ok) })
    return () => { alive = false }
  }, [])

  useEffect(() => { if (subscriptionId && isConnected) refetch?.() }, [subscriptionId, isConnected, refetch])

  // planId：ERC8004SubscriptionManager 的 `getSubscription` 结构体自带 planId，直接用；
  // 仅当链上返回 0（老结构体 / 异常）时，才退回按 (period, 实付价, 计价币) 反查。
  useEffect(() => {
    if (!subscription) { setPlanId(null); return }
    const direct = Number(subscription.planId ?? 0)
    if (direct > 0) { setPlanId(direct); return }
    let cancelled = false
    resolvePlanIdForSubscription({
      chain,
      agentId: Number(subscription.agentId),
      period: String(subscription.period ?? ''),
      amountPaid: subscription.totalPaid ?? BigInt(0),
      payToken: subscription.payToken,
    }).then((id: number | null) => { if (!cancelled) setPlanId(id) })
    return () => { cancelled = true }
  }, [chain, subscription])

  // 加载计划价格（自动续订的 session 限额需要）
  useEffect(() => {
    if (!planId) { setPlanPriceWei(''); return }
    getPlanDetails(planId, chain)
      .then((p: any) => {
        if (p && p.price > BigInt(0)) {
          setPlanPriceWei(p.price.toString())
          setPlanPeriod(Number(p.billingPeriod))
        }
      })
      .catch(() => {})
  }, [planId, chain, getPlanDetails])

  if (!isConnected) {
    return <div className="max-w-4xl mx-auto text-center py-20"><AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" /><h2 className="heading-md mb-3">{t('common.connectWallet')}</h2><p className="body text-text-muted">{t('userSubscriptionDetail.connectDesc')}</p></div>
  }
  if (isLoading) return <div className="flex items-center justify-center py-32"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
  if (!subscription) {
    return <div className="max-w-4xl mx-auto text-center py-20"><AlertCircle className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" /><h2 className="heading-md mb-3">{t('userSubscriptionDetail.notFound')}</h2><Link href="/user/dashboard" className="btn-primary text-sm inline-block">{t('userSubscriptionDetail.backToDashboard')}</Link></div>
  }

  const isActive = subscription.isActive === true
  const endDate = new Date(Number(subscription.endDate) * 1000)
  const startDate = new Date(Number(subscription.startDate) * 1000)
  const isErrorMsg = /fail|error|not connected|not configured|失败/i.test(message)

  // 计价币展示元数据：token 计划（轨 A，USDC/USDT）按 6/18 位精度，原生币计划按 18 位。
  const payMeta = resolvePayTokenMeta(subscription.payToken, chain)
  const priceDecimals = payMeta?.decimals ?? 18
  const priceSymbol = payMeta?.symbol ?? 'BNB'

  // Renew via the selected payment rail.
  const handleRenew = async () => {
    if (!address) { setMessage(t('userSubscriptionDetail.connectWalletFirst')); return }
    if (!walletClient || !publicClient) { setMessage(t('userSubscriptionDetail.walletClientNotReady')); return }
    if (!planId) { setMessage(t('userSubscriptionDetail.renewalFailed')); return }
    setIsProcessing(true); setMessage('')
    try {
      const agentId = Number(subscription.agentId)

      // Chain rail — renew the existing subscription via the contract (wagmi).
      if (payMethod === 'chain') {
        await ensureChain()
        const plan = await getPlanDetails(planId, chain)
        const hash = await processPayment(Number(subscription.subscriptionId), plan ?? undefined, chain)
        setMessage(hash ? t('userSubscriptionDetail.renewalSubmitted') : t('userSubscriptionDetail.renewalFailed'))
        setTimeout(() => refetch?.(), 5000)
        return
      }

      // Fiat / x402 rails — the unified SDK payment client (chain OR fiat/x402 access).
      const sm = new SubscriptionManager({
        contractAddress: CHAIN_CONTRACTS[chain].subscriptionManager,
        publicClient,
        walletClient,
      })
      const plan = await sm.getPlan(planId)
      const period = resolvePeriod(plan.period)
      const payments = new SubscriptionPayments({
        gatewayUrl: GATEWAY_URL,
        subscriptionManager: sm,
        walletClient,
        chain,
      })

      if (payMethod === 'fiat') {
        // Stripe 密钥未配置：入口开放但通道未就绪 → 不发起 checkout（否则 503），
        // 由方法卡片下方的「即将开通」说明兜底（见上方 fiatComingSoon 提示）。
        if (!fiatAvailable) return
        const result = await payments.pay({ method: 'fiat', subscriber: address, agentId, planId, period })
        if (result.method === 'fiat' && result.sessionUrl) window.location.assign(result.sessionUrl)
        return
      }

      // x402 — native-token period payment, verified by the Gateway.
      const result = await payments.pay({ method: 'x402', subscriber: address, agentId, planId, period })
      if (result.method === 'x402') {
        setMessage(t('userSubscriptionDetail.x402Verified', { tx: result.txHash.slice(0, 12) }))
        setTimeout(() => refetch?.(), 3000)
      }
    } catch (e: any) {
      setMessage(t('userSubscriptionDetail.failed', { message: e?.message ?? e }))
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
      <Link href="/user/dashboard" className="flex items-center gap-2 text-sm text-text-muted hover:text-text-secondary transition-colors w-fit"><ArrowLeft className="w-4 h-4" /> {t('userSubscriptionDetail.backToDashboard')}</Link>

      <div className="glass-card p-8">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-accent-purple/10 flex items-center justify-center"><Brain className="w-7 h-7 text-accent-purple" /></div>
          <div>
            <h1 className="heading-md">{agent?.metadata?.name || t('userSubscriptionDetail.agentNumber', { id: subscription.agentId })}</h1>
            <div className={`text-xs font-medium mt-1 ${isActive ? 'text-green-400' : 'text-text-muted'}`}>{isActive ? t('userSubscriptionDetail.activeDot') : t('userSubscriptionDetail.expiredDot')}</div>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 mb-6">
          {[
            { label: t('userSubscriptionDetail.statusLabel'), value: isActive ? t('userSubscriptionDetail.active') : t('userSubscriptionDetail.expired'), icon: isActive ? CheckCircle : AlertCircle, color: isActive ? 'text-green-400' : 'text-text-muted' },
            { label: t('userSubscriptionDetail.startedLabel'), value: startDate.toLocaleDateString(), icon: Clock, color: 'text-text-secondary' },
            { label: isActive ? t('userSubscriptionDetail.expiresLabel') : t('userSubscriptionDetail.expired'), value: endDate.toLocaleDateString(), icon: CreditCard, color: 'text-text-secondary' },
          ].map(s => (
            <div key={s.label} className="p-4 rounded-xl bg-white/3 border border-white/5">
              <s.icon className={`w-4 h-4 ${s.color} mb-2`} />
              <div className="text-xs text-text-muted">{s.label}</div>
              <div className="text-sm font-semibold mt-0.5">{s.value}</div>
            </div>
          ))}
        </div>

        {message && <div className={`p-3 rounded-lg text-sm mb-4 ${isErrorMsg ? 'bg-red-400/5 border border-red-400/10 text-red-400' : 'bg-green-400/5 border border-green-400/10 text-green-400'}`}>{message}</div>}

        {isActive && (
          <div className="mb-5">
            <div className="text-sm font-medium text-text-secondary mb-2">{t('userSubscriptionDetail.renewWith')}</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'chain', label: t('userSubscriptionDetail.methodWallet'), icon: Wallet, hint: t('userSubscriptionDetail.methodWalletHint') },
                { id: 'fiat', label: t('userSubscriptionDetail.methodCard'), icon: CreditCard, hint: t('userSubscriptionDetail.methodCardHint') },
                { id: 'x402', label: 'x402', icon: Zap, hint: t('userSubscriptionDetail.methodX402Hint') },
              ] as const).map(m => {
                // 法币入口常显可选：Stripe 密钥未配置时也展示入口，只是文案提示
                // 「即将开通」；点击续费不发起 checkout，直接给出占位说明（见 handleRenew）。
                const notYetOpen = m.id === 'fiat' && !fiatAvailable
                const selected = payMethod === m.id
                return (
                  <button key={m.id} onClick={() => setPayMethod(m.id)}
                    className={`p-3 rounded-xl border text-left transition-colors ${selected ? 'border-accent-purple bg-accent-purple/10' : 'border-white/5 bg-white/3 hover:bg-white/5'}`}>
                    <m.icon className={`w-4 h-4 mb-1.5 ${selected ? 'text-accent-purple' : 'text-text-muted'}`} />
                    <div className="text-sm font-medium">{m.label}</div>
                    <div className="text-xs text-text-muted mt-0.5">{notYetOpen ? t('userSubscriptionDetail.methodCardComingSoon') : m.hint}</div>
                  </button>
                )
              })}
            </div>
            {payMethod === 'fiat' && !fiatAvailable && (
              <div className="mt-2 text-xs text-text-secondary">{t('userSubscriptionDetail.fiatComingSoon')}</div>
            )}
          </div>
        )}

        <div className="flex gap-3">
          {isActive && (
            <button onClick={handleRenew} disabled={isProcessing} className="btn-primary text-sm px-6 py-2 disabled:opacity-40">
              {isProcessing ? t('userSubscriptionDetail.processing') : payMethod === 'chain' ? t('userSubscriptionDetail.renewWallet') : payMethod === 'fiat' ? t('userSubscriptionDetail.renewCard') : t('userSubscriptionDetail.renewX402')}
            </button>
          )}
          {isActive && (
            <button onClick={async () => { if (!confirm(t('userSubscriptionDetail.confirmCancel'))) return; setIsCancelling(true); try { await ensureChain(); await cancelSubscription(Number(subscription.subscriptionId), chain); setMessage(t('userSubscriptionDetail.cancelled')); refetch?.() } catch(e: any) { setMessage(t('userSubscriptionDetail.failed', { message: e.message })) } finally { setIsCancelling(false) } }} disabled={isCancelling} className="btn-secondary text-sm px-6 py-2 disabled:opacity-40 text-red-400/80">{isCancelling ? t('userSubscriptionDetail.cancelling') : t('userSubscriptionDetail.cancel')}</button>
          )}
          <Link href={`/user/chat/${subscription.agentId}`} className="btn-secondary text-sm px-6 py-2">{t('userSubscriptionDetail.chat')}</Link>
        </div>
      </div>

      {isActive && planId && planPriceWei && (
        <AutoRenewCard
          agentId={Number(subscription.agentId)}
          planId={planId}
          subscriptionId={Number(subscription.subscriptionId)}
          planPriceWei={planPriceWei}
          priceDisplay={`${formatUnits(BigInt(planPriceWei), priceDecimals)} ${priceSymbol} / ${['day', 'week', 'month', 'quarter', 'year'][planPeriod] ?? 'period'}`}
          isActive={isActive}
          expiresAt={subscription.endDate}
          chain={chain}
          payToken={subscription.payToken}
        />
      )}
    </div>
  )
}
