'use client'

// ---------------------------------------------------------------------------
// Agent 面板 · 订阅板块（C-5 站内管理）
// ---------------------------------------------------------------------------
// 基于 useUserSubscriptions 在面板内直接完成续订（processPayment）与
// 取消（cancelSubscription）；钱包仅作为底层支付入口。
// ---------------------------------------------------------------------------

import { useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowRight, CreditCard, Loader2, MessageSquare, RefreshCw, XCircle, Wallet } from 'lucide-react'
import type { Subscription } from '@/hooks/user/useUserSubscriptions'
import type { AgentNameFn } from './shared'
import { formatOxa } from '@/lib/format'

export default function SubscriptionsTab({ subscriptions, loading, agentName, walletConnected, processPayment, cancelSubscription, refetch }: {
  subscriptions: Subscription[] | null | undefined
  loading: boolean
  agentName: AgentNameFn
  walletConnected: boolean
  processPayment: (subscriptionId: number) => Promise<string | undefined>
  cancelSubscription: (subscriptionId: number) => Promise<string | undefined>
  refetch: () => void
}) {
  const { t } = useTranslation()
  const [busyId, setBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [txInfo, setTxInfo] = useState<string | null>(null)

  const count = subscriptions?.length ?? 0

  const run = async (id: number, fn: (sid: number) => Promise<string | undefined>, doneMsg: string) => {
    if (!walletConnected) { setActionError(t('subscriptionsTab.connectWalletFirst')); return }
    setBusyId(id); setActionError(null); setTxInfo(null)
    try {
      const hash = await fn(id)
      if (hash) {
        setTxInfo(t('subscriptionsTab.txSubmitted', { doneMsg, hash: `${hash.slice(0, 10)}...${hash.slice(-6)}` }))
        setTimeout(() => refetch(), 5000)
      }
    } catch (e: any) {
      setActionError(e.message || t('subscriptionsTab.operationFailed'))
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }

  if (count === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <CreditCard className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">{t('subscriptionsTab.emptyTitle')}</p>
        <Link href="/marketplace" className="btn-primary text-sm inline-block">{t('subscriptionsTab.browseAgents')}</Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-text-muted">{t('subscriptionsTab.manageHint')}</p>
        <button onClick={refetch} className="btn-secondary text-sm py-2"><RefreshCw className="w-4 h-4" /> {t('subscriptionsTab.refresh')}</button>
      </div>

      {actionError && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">{actionError}</div>
      )}
      {txInfo && (
        <div className="p-3 bg-green-500/10 border border-green-500/20 rounded-lg text-sm text-green-400">{txInfo}</div>
      )}
      {!walletConnected && (
        <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-sm text-yellow-300 flex items-center gap-2">
          <Wallet className="w-4 h-4 shrink-0" /> {t('subscriptionsTab.walletNotConnected')}
        </div>
      )}

      <div className="space-y-3">
        {subscriptions!.map(sub => {
          const id = Number(sub.subscriptionId)
          const busy = busyId === id
          return (
            <div key={sub.subscriptionId.toString()} className="glass-card glass-card-hover p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-green-400/10 flex items-center justify-center flex-shrink-0">
                    <CreditCard className="w-4 h-4 text-green-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{agentName(Number(sub.agentId))}</div>
                    <div className="text-xs text-text-muted mt-0.5">
                      {Number(sub.totalPaid) > 0 ? t('subscriptionsTab.paid', { amount: formatOxa(sub.totalPaid) }) : t('subscriptionsTab.subscribed')} · {t('subscriptionsTab.expiresOn', { date: new Date(Number(sub.endDate) * 1000).toLocaleDateString() })}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${sub.isActive ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                    {sub.isActive ? t('subscriptionsTab.statusActive') : t('subscriptionsTab.statusExpired')}
                  </span>
                  {sub.isActive && (
                    <button
                      onClick={() => run(id, () => cancelSubscription(id), t('subscriptionsTab.cancelled'))}
                      disabled={busy}
                      className="p-2 rounded-lg hover:bg-red-500/10 text-text-muted hover:text-red-400 transition-colors disabled:opacity-30"
                      title={t('subscriptionsTab.cancelTitle')}
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                    </button>
                  )}
                  <button
                    onClick={() => run(id, () => processPayment(id), t('subscriptionsTab.renewalSubmitted'))}
                    disabled={busy}
                    className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    {sub.isActive ? t('subscriptionsTab.renew') : t('subscriptionsTab.resubscribe')}
                  </button>
                  <Link href={`/user/chat/${Number(sub.agentId)}`} className="btn-secondary text-xs py-1.5 px-3">
                    <MessageSquare className="w-3.5 h-3.5" /> {t('subscriptionsTab.chat')}
                  </Link>
                </div>
              </div>
            </div>
          )
        })}
        <div className="flex justify-center">
          <Link href="/user/subscriptions" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
            {t('subscriptionsTab.details')} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  )
}
