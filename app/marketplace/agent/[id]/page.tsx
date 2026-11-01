// app/marketplace/agent/[id]/page.tsx — Agent Detail with Skills + Reviews
'use client'

import { useTranslation } from 'react-i18next'
import { useParams, useSearchParams } from 'next/navigation'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAgentDetail } from '@/hooks/aimarket/useAgentRegistry'
import { ReputationPanel } from '@/components/agent/ReputationPanel'
import { AgentPassport, AgentReceiptsCard } from '@/components/agent/AgentPassport'
import { AgentTransferCard } from '@/components/agent/AgentTransferCard'
import { useAgentReputation } from '@/hooks/useAgentReputation'
import { useAgentReviews } from '@/components/agent/hooks/useAgentReviews'
import { useSubscription, BillingPeriod, BILLING_PERIOD_TO_ONCHAIN, type SubscriptionChain } from '@/components/agent/hooks/useSubscription'
import { useHasActiveSubscription } from '@/components/guard/SubscriptionGuard'
import { useCentralSubscription } from '@/hooks/useCentralSubscription'
import { resolvePayTokenMeta, NATIVE_SYMBOL, DEFAULT_CHAIN_KEY } from '@/lib/contract-addresses'
import { formatUnits } from 'viem'
import { shortAddress } from '@/lib/format'
import { gatewayFetch } from '@/lib/gateway'
import { fetchFiatAvailable } from '@/lib/payment-rails'
import { useAccount } from 'wagmi'
import {
  Brain, Star, Zap, MessageSquare, ExternalLink, ArrowLeft, Sparkles,
  CheckCircle, Loader2, AlertCircle, Terminal, Code2, CreditCard
} from 'lucide-react'
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'

/** 079：信誉主口径 = 护照「观测三态」；三种态都是「掌握多少观测」，不是好坏。 */
const REP_STATE_STYLE: Record<'verified' | 'limited' | 'unobserved', string> = {
  verified: 'bg-green-400/10 text-green-400',
  limited: 'bg-yellow-400/10 text-yellow-400',
  unobserved: 'bg-white/5 text-text-muted',
}

export default function AgentDetailPage() {
  const { t } = useTranslation()
  const params = useParams()
  const searchParams = useSearchParams()
  const agentId = Number(params.id)
  // 多链：?chain=bsc|ethereum|base|central 精确命中。不带 ?chain=（外部直链 / 手改 URL）
  // 时**不**在前端兜底成默认链 —— 网关会按 central → bsc → ethereum → base 跨链查找
  // 并在响应里返回实际命中的 chain，这里以响应为准回填，供订阅 / 声誉 / 对话链接使用。
  const chainParam = searchParams.get('chain') || ''
  const { address, isConnected } = useAccount()

  const { data: agentDetail, isLoading: isLoadingAgent } = useAgentDetail(agentId, chainParam)
  const chain = (agentDetail?.chain || chainParam || DEFAULT_CHAIN_KEY) as SubscriptionChain
  const { data: reputationLens } = useAgentReputation(chain, agentId)
  const { data: reviews, isLoading: reviewsLoading } = useAgentReviews(chain, agentId)
  const { getAgentPlans, agentPlans, subscribe, isSubscribing, isConfirming, getUserSubscriptions } = useSubscription()
  const { subscribeX402 } = useCentralSubscription()
  const { isValid: hasActiveSub, isLoading: isCheckingSub } = useHasActiveSubscription(agentId, chain)

  const isCentral = agentDetail?.source === 'central'
  // 对外市场链徽标（BSC / Ethereum / Base；central 走「中心化」标记，不显示链徽标）
  const publicChainLabel = chain === 'bsc' ? 'BSC' : chain === 'ethereum' ? 'Ethereum' : chain === 'base' ? 'Base' : null
  const chatHref = `/user/chat/${agentId}?chain=${chain}`

  const [activeTab, setActiveTab] = useState<'overview' | 'passport' | 'skills' | 'reviews' | 'pricing'>('overview')
  const [subscribingPlanId, setSubscribingPlanId] = useState<number | null>(null)
  const [subscribeError, setSubscribeError] = useState<string | null>(null)
  const [subscribeSuccess, setSubscribeSuccess] = useState(false)
  // 支付方式：加密货币（链上 / x402）或法币（Stripe 卡，走统一支付端点）。
  // 法币入口常显可选；Stripe 密钥未配置时仅提示「即将开通」，不发起 checkout。
  const [payRail, setPayRail] = useState<'crypto' | 'fiat'>('crypto')
  const [fiatAvailable, setFiatAvailable] = useState(false)
  useEffect(() => { let alive = true; fetchFiatAvailable().then(ok => { if (alive) setFiatAvailable(ok) }); return () => { alive = false } }, [])

  // 开发者自备收款链接（079）：公开读取上架记录；平台只跳转、不代收。
  const [paymentLink, setPaymentLink] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    gatewayFetch(`/api/v1/agent-listings/${chain}/${agentId}`)
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        const link = typeof d?.payment_link_url === 'string' ? d.payment_link_url : null
        if (alive) setPaymentLink(link)
      })
      .catch(() => { if (alive) setPaymentLink(null) })
    return () => { alive = false }
  }, [chain, agentId])

  // getAgentPlans / getUserSubscriptions 来自 useSubscription（内部已 useCallback），
  // 身份稳定（仅随 publicClient/address 变化），列入依赖不会自激循环。
  useEffect(() => { if (agentId) { getAgentPlans(agentId, chain); if (address) getUserSubscriptions() } }, [agentId, address, chain, getAgentPlans, getUserSubscriptions])

  const handleSubscribe = useCallback(async (planId: number) => {
    if (!isConnected) return
    if (isSubscribing || isConfirming) return
    setSubscribeError(null); setSubscribeSuccess(false); setSubscribingPlanId(planId)
    try {
      const plan = agentPlans.find((p: any) => Number(p.planId) === planId)
      if (!plan) return
      // 法币（卡）轨：与链上 / 中心化无关，走统一支付端点（Stripe Checkout）。
      // 定价在网关服务端完成（计划价 → 美分），前端不传金额。
      if (payRail === 'fiat') {
        if (!address) return
        // Stripe 密钥未配置：入口开放但通道未就绪 → 占位提示（见卡片上方的 fiatComingSoon）。
        if (!fiatAvailable) return
        // 链上计划由索引器给出 period（day/week/month/quarter/year）；缺失时按 billingPeriod 枚举回退。
        const period = (plan.period || (plan.billingPeriod != null ? BillingPeriod[plan.billingPeriod] : '').toLowerCase().replace(/ly$/, '') || 'month') as 'day' | 'week' | 'month' | 'year'
        const returnUrl = new URL(window.location.href)
        const cancelUrl = returnUrl.toString()
        returnUrl.searchParams.set('fiat', 'success')
        const res = await gatewayFetch('/api/v1/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            method: 'fiat', subscriber: address, agentId, planId, period, chain,
            currency: 'usd', successUrl: returnUrl.toString(), cancelUrl,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || `Gateway returned ${res.status}`)
        if (data?.sessionUrl) { window.location.assign(data.sessionUrl); return }
        throw new Error(t('agentDetail.subscriptionFailed'))
      }
      if (isCentral) {
        // 中心化 Agent：与链上相同的 x402 付费通道，按中心化计划价格 + 周期订阅。
        await subscribeX402({ agentId, planId, priceWei: plan.price, period: plan.period })
      } else {
        // 链上 Agent：订阅走对应链 SubscriptionManager（钱包自动切网）。
        // 计划 payToken 非零（USDT/USDC）时走 ERC20 approve + subscribe。
        await subscribe(planId, plan.price > BigInt(0) ? plan.price : undefined, chain, plan.payToken || undefined)
      }
      setSubscribeSuccess(true)
      setTimeout(() => { getAgentPlans(agentId, chain); getUserSubscriptions() }, 2000)
    } catch (e: any) { setSubscribeError(e.message || t('agentDetail.subscriptionFailed')) }
    finally { setTimeout(() => setSubscribingPlanId(null), 2000) }
  }, [isConnected, isSubscribing, isConfirming, agentPlans, subscribe, getAgentPlans, getUserSubscriptions, agentId, isCentral, subscribeX402, chain, payRail, fiatAvailable, address, t])

  // 计划周期展示：链上计划用 billingPeriod 枚举，中心化计划用 period 字符串。
  const planPeriodLabel = (plan: any): string => {
    const periodStr = plan.period || BillingPeriod[plan.billingPeriod]?.toLowerCase() || ''
    if (!periodStr) return t('agentDetail.period')
    const map: Record<string, string> = {
      day: t('agentDetail.periodDay'), week: t('agentDetail.periodWeek'),
      month: t('agentDetail.periodMonth'), year: t('agentDetail.periodYear'),
      daily: t('agentDetail.periodDay'), weekly: t('agentDetail.periodWeek'),
      monthly: t('agentDetail.periodMonth'), yearly: t('agentDetail.periodYear'),
    }
    return map[periodStr] || periodStr
  }

  if (isLoadingAgent) return <AppLayout><div className="flex items-center justify-center py-32"><Brain className="w-8 h-8 text-text-muted animate-spin" /></div></AppLayout>
  if (!agentDetail) return <AppLayout><div className="max-w-4xl mx-auto text-center py-20"><Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" /><h2 className="heading-md mb-3">{t('agentDetail.notFound')}</h2><Link href="/marketplace" className="btn-primary text-sm inline-block">{t('agentDetail.backToMarketplace')}</Link></div></AppLayout>

  const meta = (agentDetail.metadata || {}) as any
  const tags = (meta.tags || []) as string[]
  const price = meta.pricing
  // 082：按次价 = 美元美分（结算固定 USDC）；旧 metadata 只有 amount，按原生币展示。
  const priceText = typeof price?.usdCents === 'number' && price.usdCents > 0
    ? `$${(price.usdCents / 100).toFixed(2)} USDC`
    : price?.amount
      ? `${price.amount} ${price.currency || NATIVE_SYMBOL[chain] || NATIVE_SYMBOL[DEFAULT_CHAIN_KEY]}`
      : null
  const pricePeriod = price?.type === 'subscription' ? t('agentDetail.perMonth') : t('agentDetail.perUse')
  const skills = (meta.skills || []) as any[]
  // 079 口径收敛：对外主口径是护照「观测三态」；旧 reputation-lens 综合分降级为
  // 「链上评分」区块（头像下方仅在 hover 提示口径，颜色弱化为次要信息）。
  const repState = agentDetail.reputation?.state ?? 'unobserved'
  const repSuccessRate = agentDetail.reputation?.successRate ?? null
  const rating = reputationLens?.composite != null ? (reputationLens.composite * 100).toFixed(1) : '—'
  const count = reputationLens?.reviewCount ?? 0

  const subCta = hasActiveSub ? (
    <Link href={chatHref} className="btn-primary text-sm px-6 py-2.5 flex items-center gap-2">
      <CheckCircle className="w-4 h-4" /> {t('agentDetail.chatWithAgent')}
    </Link>
  ) : isCheckingSub ? (
    <button disabled className="btn-primary text-sm px-6 py-2.5 opacity-60 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('agentDetail.checking')}</button>
  ) : (
    <button onClick={() => setActiveTab('pricing')} className="btn-primary text-sm px-6 py-2.5 flex items-center gap-2"><Sparkles className="w-4 h-4" /> {t('agentDetail.subscribe')}</button>
  )

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto py-8 px-6 space-y-8">
        <Link href="/marketplace" className="flex items-center gap-2 text-sm text-text-muted hover:text-text-secondary transition-colors w-fit"><ArrowLeft className="w-4 h-4" /> {t('agentDetail.backToMarketplace')}</Link>

        {/* Hero */}
        <div className="glass-card p-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-accent-purple/5 blur-[80px] rounded-full" />
          <div className="relative flex flex-col sm:flex-row gap-6">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-accent-purple/20 to-accent-cyan/10 border border-white/10 flex items-center justify-center flex-shrink-0">
              <Brain className="w-10 h-10 text-accent-purple" />
            </div>
            <div className="flex-1">
              <h1 className="heading-md mb-2">{meta.name || `Agent #${agentId}`}</h1>
              <p className="body text-text-secondary mb-4">{meta.description || t('agentDetail.noDescription')}</p>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className={`px-2 py-0.5 rounded-full ${REP_STATE_STYLE[repState]}`}>{t(`passport.state_${repState}`)}</span>
                {repSuccessRate !== null && (
                  <span className="text-text-muted">{t('passport.successRate')} {(repSuccessRate * 100).toFixed(0)}%</span>
                )}
                <span className="flex items-center gap-1 text-text-muted" title={t('reputation.legacyNote')}><Star className="w-3.5 h-3.5" /> {rating} ({count} {t('agentDetail.reviews')})</span>
                {priceText && <span className="px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{priceText}{pricePeriod}</span>}
                {isCentral && <span className="px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{t('agentDetail.central')}</span>}
                {publicChainLabel && <span className="px-2 py-0.5 rounded-full bg-yellow-400/10 text-yellow-400">{publicChainLabel}</span>}
                {tags.slice(0, 5).map((t: string) => <span key={t} className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">{t}</span>)}
                {hasActiveSub && <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-400/10 text-green-400"><CheckCircle className="w-3 h-3" /> {t('agentDetail.subscribed')}</span>}
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:self-start flex-shrink-0">
              {subCta}
              {/* 未订阅时也会打开对话页，由 SubscriptionGuard 给出订阅门槛，
                  因此文案用「打开对话」而不是「试用」——后者暗示无需订阅即可使用。 */}
              <Link href={chatHref} className="btn-secondary text-sm px-6 py-2.5 flex items-center gap-2"><Zap className="w-4 h-4" /> {t('agentDetail.openChat')}</Link>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-white/3 rounded-xl w-fit flex-wrap">
          {[
            { id: 'overview' as const, label: t('agentDetail.overview') },
            { id: 'passport' as const, label: t('passport.tab') },
            { id: 'skills' as const, label: `${t('agentDetail.skillsTab')}${skills?.length ? ` (${skills.length})` : ''}` },
            { id: 'reviews' as const, label: t('agentDetail.reviews') },
            { id: 'pricing' as const, label: hasActiveSub ? t('agentDetail.pricingChecked') : t('agentDetail.pricing') },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm transition-colors ${activeTab === tab.id ? 'bg-white/10 text-text-primary' : 'text-text-muted hover:text-text-secondary'}`}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Overview */}
        {activeTab === 'overview' && (
          <div className="grid md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-4">
              <div className="glass-card p-6">
                <h2 className="text-lg font-semibold mb-4">{t('agentDetail.description')}</h2>
                <p className="text-sm text-text-secondary leading-relaxed">{meta.description || t('agentDetail.noDescProvided')}</p>
              </div>
              {tags.length > 0 && (
                <div className="glass-card p-6">
                  <h2 className="text-lg font-semibold mb-3">{t('agentDetail.tags')}</h2>
                  <div className="flex flex-wrap gap-2">{tags.map((t: string) => <span key={t} className="px-3 py-1 rounded-full bg-white/5 text-sm text-text-secondary">{t}</span>)}</div>
                </div>
              )}
            </div>
            <div className="space-y-4">
              <ReputationPanel chain={chain} agentId={agentId} />
              {/* 转移入口：组件内部仅在「已连接且是 owner」时渲染；central agent 无链上 NFT */}
              {!isCentral && <AgentTransferCard chain={chain} agentId={agentId} />}
              {meta.website && (
                <a href={meta.website} target="_blank" className="glass-card glass-card-hover p-4 flex items-center gap-3 text-sm">
                  <ExternalLink className="w-4 h-4 text-accent-cyan" /> {meta.website.replace(/^https?:\/\//, '')}
                </a>
              )}
              {meta.github && (
                <a href={meta.github} target="_blank" className="glass-card glass-card-hover p-4 flex items-center gap-3 text-sm">
                  <ExternalLink className="w-4 h-4 text-accent-purple" /> GitHub
                </a>
              )}
              {paymentLink && (
                <a
                  href={paymentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="glass-card glass-card-hover p-4 flex items-center gap-3 text-sm"
                >
                  <CreditCard className="w-4 h-4 text-green-400" /> {t('agentDetail.viewPaymentLink')}
                </a>
              )}
            </div>
          </div>
        )}

        {/* Passport tab (071 — 描述 / 端点 / 观测三态 / 最近回执) */}
        {activeTab === 'passport' && (
          <div className="space-y-4">
            <AgentPassport
              chain={agentDetail.chain}
              agentId={agentId}
              owner={agentDetail.owner}
              spec={agentDetail.spec}
              endpoints={agentDetail.endpoints}
              reputation={agentDetail.reputation}
            />
            <AgentReceiptsCard chain={agentDetail.chain} agentId={agentId} />
          </div>
        )}

        {/* Skills tab (new — P1 #10) */}
        {activeTab === 'skills' && (
          <div className="space-y-4">
            {!skills || skills.length === 0 ? (
              <div className="glass-card p-8 text-center">
                <Terminal className="w-10 h-10 text-text-muted mx-auto mb-3 opacity-30" />
                <h3 className="font-semibold mb-1">{t('agentDetail.noSkills')}</h3>
                <p className="text-sm text-text-muted">{t('agentDetail.noSkillsDesc')}</p>
              </div>
            ) : (
              skills.map((skill: any, i: number) => (
                <div key={i} className="glass-card p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Code2 className="w-4 h-4 text-accent-cyan" />
                    <span className="font-semibold text-sm">{skill.name || `Skill #${i + 1}`}</span>
                  </div>
                  {skill.description && <p className="text-sm text-text-secondary mb-3">{skill.description}</p>}
                  {(skill.inputSchema || skill.outputSchema) && (
                    <div className="grid sm:grid-cols-2 gap-3 mt-3">
                      {skill.inputSchema && (
                        <details className="text-xs" open>
                          <summary className="cursor-pointer font-medium text-text-muted mb-2 hover:text-text-secondary">{t('agentDetail.inputSchema')}</summary>
                          <pre className="p-3 rounded-lg bg-white/3 border border-white/5 text-xs overflow-auto max-h-48">{JSON.stringify(skill.inputSchema, null, 2)}</pre>
                        </details>
                      )}
                      {skill.outputSchema && (
                        <details className="text-xs">
                          <summary className="cursor-pointer font-medium text-text-muted mb-2 hover:text-text-secondary">{t('agentDetail.outputSchema')}</summary>
                          <pre className="p-3 rounded-lg bg-white/3 border border-white/5 text-xs overflow-auto max-h-48">{JSON.stringify(skill.outputSchema, null, 2)}</pre>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Reviews tab (new — P1 #11) */}
        {activeTab === 'reviews' && (
          <div className="space-y-6">
            {/* Rating summary */}
            <div className="glass-card p-6 text-center">
              <div className="text-4xl font-bold mb-1">⭐ {rating || '—'}</div>
              <div className="text-sm text-text-muted">{count ? t('agentDetail.totalReviews', { count }) : t('agentDetail.noReviews')}</div>
            </div>

            {/* Review list (逐条评价) */}
            <div className="glass-card p-6">
              <h3 className="font-semibold mb-4 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-accent-cyan" /> {t('agentDetail.allReviews')}
              </h3>
              {reviewsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 text-text-muted animate-spin" />
                </div>
              ) : reviews && reviews.length > 0 ? (
                <div className="space-y-3">
                  {reviews.map(r => (
                    <div key={`${r.client}-${r.index}`} className={`p-4 rounded-xl bg-white/3 border border-white/5 ${r.isRevoked ? 'opacity-60' : ''}`}>
                      <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <div className="flex gap-0.5">
                            {[1,2,3,4,5].map(n => (
                              <Star key={n} className={`w-4 h-4 ${n <= Math.round((r.score / 100) * 5) ? 'text-yellow-400 fill-yellow-400' : 'text-text-muted/30'}`} />
                            ))}
                          </div>
                          <span className="text-xs text-text-muted">{r.score}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {r.isRevoked && (
                            <span className="px-2 py-0.5 rounded-full bg-red-400/10 text-red-400 text-xs">{t('agentDetail.revoked')}</span>
                          )}
                          <span className="text-xs font-mono text-text-muted">{shortAddress(r.client)}</span>
                        </div>
                      </div>
                      {(r.tag1 || r.tag2) && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.tag1 && <span className="px-2 py-0.5 rounded-full bg-accent-purple/10 text-accent-purple text-xs">{r.tag1}</span>}
                          {r.tag2 && <span className="px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan text-xs">{r.tag2}</span>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-text-muted">{t('agentDetail.noReviews')}</p>
              )}
            </div>
          </div>
        )}

        {/* Pricing */}
        {activeTab === 'pricing' && (
          <div className="space-y-6">
            {hasActiveSub && (
              <div className="p-5 rounded-xl bg-green-400/5 border border-green-400/10 flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-green-400" />
                <div><p className="text-sm font-medium text-green-400">{t('agentDetail.youSubscribed')}</p><p className="text-xs text-text-muted mt-0.5"><Link href={chatHref} className="text-accent-cyan hover:underline">{t('agentDetail.startChatting')}</Link></p></div>
              </div>
            )}
            {subscribeError && <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {subscribeError}</div>}
            {subscribeSuccess && <div className="p-4 rounded-xl bg-green-400/5 border border-green-400/10 text-sm text-green-400 flex items-center gap-2"><CheckCircle className="w-4 h-4" /> {t('agentDetail.subSuccess')}</div>}
            {agentPlans?.length > 0 && (
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-medium text-text-secondary">{t('agentDetail.payMethod')}</span>
                <div className="inline-flex rounded-xl border border-white/5 bg-white/3 p-0.5">
                  {([['crypto', 'agentDetail.payMethodCrypto'], ['fiat', 'agentDetail.payMethodFiat']] as const).map(([rail, key]) => (
                    <button key={rail} onClick={() => setPayRail(rail)}
                      className={`px-3 py-1.5 text-xs rounded-[10px] transition-colors ${payRail === rail ? 'bg-accent-purple/10 text-accent-purple' : 'text-text-muted hover:text-text-secondary'}`}>
                      {t(key)}
                    </button>
                  ))}
                </div>
                {/* Stripe 密钥未配置：入口可见可选，仅提示「即将开通」 */}
                {payRail === 'fiat' && !fiatAvailable && <span className="text-xs text-text-secondary">{t('agentDetail.fiatComingSoon')}</span>}
              </div>
            )}
            <div className="grid md:grid-cols-2 gap-4">
              {agentPlans?.length > 0 ? agentPlans.map((plan: any) => {
                const planId = Number(plan.planId)
                const isLoading = (isSubscribing || isConfirming) && planId === subscribingPlanId
                const label = hasActiveSub ? t('agentDetail.alreadySubscribed') : isLoading ? t('agentDetail.confirming') : !isConnected ? t('agentDetail.connectWallet') : t('agentDetail.subscribe')
                const periodLabel = planPeriodLabel(plan)
                // 价格展示：白名单稳定币（USDT/USDC）按其 decimals，原生币按链符号。
                // formatUnits 做 BigInt 精确换算（Number(price)/10^decimals 在 6 位 USDC
                // 大额时同样会丢精度）。
                const payMeta = resolvePayTokenMeta(plan.payToken, chain)
                const chainAmount = payMeta
                  ? `${formatUnits(plan.price, payMeta.decimals)} ${payMeta.symbol}`
                  : `${formatUnits(plan.price, 18)} ${NATIVE_SYMBOL[chain] || NATIVE_SYMBOL[DEFAULT_CHAIN_KEY]}`
                // 定价基准是美元（081）：计划设了美元价就作为主价格（法币实收该值，
                // 不随行情漂移），链上实收的 wei 作为副行说明。
                const usdCents = typeof plan.priceUsdCents === 'number' ? plan.priceUsdCents : null
                const usdAmount = usdCents === null ? null : `$${(usdCents / 100).toFixed(2)}`
                return (
                  <div key={planId} className="glass-card glass-card-hover p-6">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-semibold">{plan.name || (isCentral ? t('agentDetail.centralPlan') : t('agentDetail.plan'))}</h3>
                      {isCentral && <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{t('agentDetail.central')}</span>}
                    </div>
                    <div className="text-3xl font-bold mb-1">{usdAmount ?? chainAmount}</div>
                    {usdAmount && (
                      <div className="text-[11px] text-text-muted mb-1">{t('agentDetail.chainAmountHint', { amount: chainAmount })}</div>
                    )}
                    <div className="text-xs text-text-muted mb-4">{t('agentDetail.perPeriod', { period: periodLabel })}</div>
                    <button onClick={() => handleSubscribe(planId)} disabled={hasActiveSub || isLoading || !isConnected}
                      className={`w-full py-2 text-sm rounded-xl transition-colors disabled:opacity-40 ${hasActiveSub ? 'bg-green-400/20 border border-green-400/20 text-green-400' : 'btn-primary'}`}>
                      {isLoading ? <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> : null}{label}
                    </button>
                  </div>
                )
              }) : <div className="md:col-span-2 glass-card p-8 text-center"><p className="text-text-muted">{t('agentDetail.noPlans')}</p></div>}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
