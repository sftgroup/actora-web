// app/user/subscriptions/page.tsx — My Subscriptions Manager
'use client'

import { useTranslation } from 'react-i18next'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount } from 'wagmi'
import { useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { useCentralSubscriptions, fetchCentralPlan, fetchPublisherPaymentLink, type CentralSubscription } from '@/hooks/user/useCentralSubscriptions'
import { useCentralSubscription } from '@/hooks/useCentralSubscription'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { SmartAccountSubscriptionsCard } from '@/components/user/SmartAccountSubscriptionsCard'
import { useState, useMemo } from 'react'
import {
  CreditCard, Clock, AlertTriangle, CheckCircle, XCircle,
  MessageSquare, RefreshCw, BarChart3, Loader2, Brain, ExternalLink, Zap
} from 'lucide-react'
import Link from 'next/link'

type TabFilter = 'active' | 'expiring' | 'expired'

/** 「即将到期」判定窗口：30 天（模块作用域常量，无需列入依赖数组） */
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000

/** 合并后的订阅项：链上订阅 + 中心化（fiat/x402）订阅，统一展示与筛选。 */
interface SubItem {
  key: string
  kind: 'chain' | 'central'
  agentId: number
  isActive: boolean
  startMs: number
  endMs: number
  chain?: any
  central?: CentralSubscription
}

export default function SubscriptionsPage() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const { subscriptions, isLoading, refetch } = useUserSubscriptions()
  const { centralSubscriptions, isLoading: isLoadingCentral, refetch: refetchCentral } = useCentralSubscriptions()
  const { subscribeX402 } = useCentralSubscription()
  const { agents: allAgents } = useAgentRegistry(100)

  const [filter, setFilter] = useState<TabFilter>('active')
  const [renewingId, setRenewingId] = useState<number | null>(null)
  const [renewError, setRenewError] = useState<string | null>(null)
  const now = Date.now()

  const centralPeriodLabel = (period?: string | null): string => {
    switch (period) {
      case 'day': return t('userSubscriptions.periodDaily')
      case 'week': return t('userSubscriptions.periodWeekly')
      case 'year': return t('userSubscriptions.periodYearly')
      default: return t('userSubscriptions.periodMonthly')
    }
  }

  const items = useMemo<SubItem[]>(() => {
    const list: SubItem[] = []
    // 链上订阅（SubscriptionManager 合约）
    for (const sub of subscriptions || []) {
      list.push({
        key: `chain-${sub.subscriptionId}`,
        kind: 'chain',
        agentId: Number(sub.agentId),
        isActive: sub.isActive === true,
        startMs: Number(sub.startDate) * 1000,
        endMs: Number(sub.endDate) * 1000,
        chain: sub,
      })
    }
    // 中心化订阅（fiat_subscriptions / x402，负 ID Agent）
    for (const cs of centralSubscriptions) {
      const endMs = cs.expiresAt ? new Date(cs.expiresAt).getTime() : 0
      list.push({
        key: `central-${cs.id}`,
        kind: 'central',
        agentId: cs.agentId,
        isActive: cs.status === 'active' && (endMs === 0 || endMs > now),
        startMs: cs.startsAt ? new Date(cs.startsAt).getTime() : 0,
        endMs,
        central: cs,
      })
    }
    return list
  }, [subscriptions, centralSubscriptions, now])

  const filtered = useMemo(() => {
    return items.filter(item => {
      const isActive = item.isActive
      const expiringSoon = isActive && item.endMs > 0 && item.endMs - now < THIRTY_DAYS
      if (filter === 'active') return isActive
      if (filter === 'expiring') return expiringSoon
      if (filter === 'expired') return !isActive
      return true
    })
  }, [items, filter, now])

  /** 只有 x402（平台记账）与 publisher（发布者收款页）两种链下订阅可续。 */
  const canRenewCentral = (cs?: CentralSubscription) => !!cs && (cs.provider === 'x402' || cs.provider === 'publisher')

  /**
   * 链下订阅续订。
   * - publisher：平台不代收，跳到发布者自备收款页（付款后由其回调落账）。
   * - x402：同一 x402 通道，按计划价格 + 周期复付。
   */
  const renewCentral = async (cs: CentralSubscription) => {
    if (renewingId === cs.id) return
    setRenewError(null); setRenewingId(cs.id)
    try {
      if (cs.provider === 'publisher') {
        const link = await fetchPublisherPaymentLink(cs.agentId)
        if (!link) throw new Error(t('userSubscriptions.publisherNoLink'))
        window.open(link, '_blank', 'noopener,noreferrer')
        return
      }
      const plan = await fetchCentralPlan(cs.agentId)
      if (!plan) throw new Error(t('userSubscriptions.noActivePlan'))
      await subscribeX402({ agentId: cs.agentId, planId: plan.planId, priceWei: plan.priceWei, period: plan.period })
      setTimeout(() => { refetchCentral(); refetch() }, 2000)
    } catch (e: any) {
      setRenewError(e.message || t('userSubscriptions.renewalFailed'))
    } finally {
      setTimeout(() => setRenewingId(null), 2000)
    }
  }

  if (!isConnected) {
    return (
      <AppLayout><div className="max-w-4xl mx-auto text-center py-20">
        <AlertTriangle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
        <h2 className="heading-md mb-3">{t('userSubscriptions.connectTitle')}</h2>
        <p className="body text-text-muted">{t('userSubscriptions.connectDesc')}</p>
      </div></AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center"><CreditCard className="w-5 h-5 text-accent-purple" /></div>
              {t('userSubscriptions.title')}
            </h1>
            <p className="body text-text-secondary mt-1">{t('userSubscriptions.desc')}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { refetch(); refetchCentral() }} disabled={isLoading || isLoadingCentral} className="btn-secondary text-sm py-2 px-3">
              <RefreshCw className={`w-4 h-4 ${isLoading || isLoadingCentral ? 'animate-spin' : ''}`} />
            </button>
            <Link href="/marketplace" className="btn-primary text-sm py-2"><Brain className="w-4 h-4" /> {t('userSubscriptions.browse')}</Link>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-white/3 rounded-xl w-fit">
          {[
            { key: 'active' as TabFilter, label: t('userSubscriptions.tabActive') },
            { key: 'expiring' as TabFilter, label: t('userSubscriptions.tabExpiring') },
            { key: 'expired' as TabFilter, label: t('userSubscriptions.tabExpired') },
          ].map(tab => (
            <button key={tab.key} onClick={() => setFilter(tab.key)}
              className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${
                filter === tab.key ? 'bg-white/10 text-text-primary' : 'text-text-muted hover:text-text-secondary'
              }`}>{tab.label}</button>
          ))}
        </div>

        {/* 智能账户订阅（自动续订产生的订阅归属智能账户，EOA 列表查不到） */}
        <SmartAccountSubscriptionsCard />

        {/* List */}
        {isLoading || isLoadingCentral ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 glass-card">
            <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
            <h3 className="font-semibold mb-1">{filter === 'active' ? t('userSubscriptions.noActiveSubs') : filter === 'expiring' ? t('userSubscriptions.noExpiringSubs') : t('userSubscriptions.noExpiredSubs')}</h3>
            <p className="body text-text-muted mb-4">
              {filter === 'active' ? t('userSubscriptions.emptyActive') :
               filter === 'expiring' ? t('userSubscriptions.emptyExpiring') :
               t('userSubscriptions.emptyExpired')}
            </p>
            <Link href="/marketplace" className="btn-primary text-sm inline-block"><Brain className="w-4 h-4" /> {t('userSubscriptions.browseMarketplace')}</Link>
          </div>
        ) : (
          <>
            {renewError && (
              <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> {renewError}
              </div>
            )}
            <div className="space-y-3">
              {filtered.map(item => {
                const agent = allAgents.find(a => a.id === item.agentId)
                const isActive = item.isActive
                const daysLeft = item.endMs > 0 ? Math.ceil((item.endMs - now) / (24 * 60 * 60 * 1000)) : 0
                const expiringSoon = isActive && daysLeft > 0 && daysLeft < 30
                const isRenewing = item.kind === 'central' && renewingId === item.central?.id

                return (
                  <div key={item.key} className="glass-card glass-card-hover p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex gap-4 flex-1 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-6 h-6 text-accent-purple" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <h3 className="font-semibold truncate">{agent?.metadata?.name || t('userSubscriptions.agentNumber', { id: item.agentId })}</h3>
                            {item.kind === 'central' && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{t('userSubscriptions.central')}</span>
                            )}
                            <span className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1 ${
                              isActive ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'
                            }`}>
                              {isActive ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                              {isActive ? t('userSubscriptions.active') : t('userSubscriptions.expired')}
                            </span>
                          </div>
                          <p className="text-sm text-text-muted line-clamp-1">{agent?.metadata?.description}</p>
                          <div className="flex flex-wrap gap-3 text-xs text-text-muted mt-2">
                            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {t('userSubscriptions.started', { date: item.startMs > 0 ? new Date(item.startMs).toLocaleDateString() : '—' })}</span>
                            {isActive && item.endMs > 0 && (
                              <span className={`flex items-center gap-1 ${expiringSoon ? 'text-yellow-400' : ''}`}>
                                <Clock className="w-3 h-3" />
                                {expiringSoon ? '⏰' : ''} {t('userSubscriptions.daysLeft', { count: daysLeft })}
                              </span>
                            )}
                            {item.kind === 'central' && item.central ? (
                              <>
                                <span className="flex items-center gap-1">
                                  {item.central.provider === 'publisher'
                                    ? <><ExternalLink className="w-3 h-3" /> {t('userSubscriptions.publisherRail')} · {centralPeriodLabel(item.central.period)}</>
                                    : <><Zap className="w-3 h-3" /> {item.central.provider} · {centralPeriodLabel(item.central.period)}</>}
                                </span>
                                {item.central.amountCents > 0 && (
                                  <span className="flex items-center gap-1"><CreditCard className="w-3 h-3" /> {t('userSubscriptions.paid', { amount: (item.central.amountCents / 100).toFixed(2) })}</span>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-1"><BarChart3 className="w-3 h-3" /> {t('userSubscriptions.calls', { count: Number(item.chain?.currentUsage) || 0 })}</span>
                                <span className="flex items-center gap-1"><CreditCard className="w-3 h-3" /> {t('userSubscriptions.spent', { amount: (Number(item.chain?.totalPaid || 0) / 1e18).toFixed(4) })}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <Link href={`/user/chat/${item.agentId}`} className="btn-primary text-xs py-1.5 px-3">
                          <MessageSquare className="w-3.5 h-3.5" /> {t('userSubscriptions.chat')}
                        </Link>
                        {item.kind === 'central' && canRenewCentral(item.central) ? (
                          <button
                            onClick={() => renewCentral(item.central!)}
                            disabled={isRenewing}
                            className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-40"
                          >
                            {isRenewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <>{item.central!.provider === 'publisher' ? <ExternalLink className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />} {t('userSubscriptions.renew')}</>}
                          </button>
                        ) : item.kind === 'central' ? null : (
                          <Link href={`/user/subscriptions/${item.chain?.subscriptionId}`} className="btn-secondary text-xs py-1.5 px-3">
                            <ExternalLink className="w-3.5 h-3.5" /> {t('userSubscriptions.details')}
                          </Link>
                        )}
                      </div>
                    </div>
                    {/* Expiration warning */}
                    {expiringSoon && (
                      <div className="mt-4 p-3 rounded-lg bg-yellow-400/5 border border-yellow-400/10 text-sm text-yellow-400/80 flex items-center justify-between">
                        <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {t('userSubscriptions.expiresIn', { count: daysLeft, date: new Date(item.endMs).toLocaleDateString() })}</span>
                        {item.kind === 'central'
                          ? (canRenewCentral(item.central)
                              ? <button onClick={() => renewCentral(item.central!)} disabled={isRenewing} className="font-medium hover:text-yellow-400 transition-colors">{t('userSubscriptions.renew')} →</button>
                              : null)
                          : <Link href={`/user/subscriptions/${item.chain?.subscriptionId}`} className="font-medium hover:text-yellow-400 transition-colors">{t('userSubscriptions.renew')} →</Link>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  )
}
