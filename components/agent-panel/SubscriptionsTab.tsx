'use client'

import Link from 'next/link'
import { ArrowRight, CreditCard, Loader2, MessageSquare } from 'lucide-react'
import type { Subscription } from '@/hooks/user/useUserSubscriptions'
import type { AgentNameFn } from './shared'

/** 订阅板块：订阅列表 + 到期状态。 */
export default function SubscriptionsTab({ subscriptions, loading, agentName }: {
  subscriptions: Subscription[] | null | undefined
  loading: boolean
  agentName: AgentNameFn
}) {
  const count = subscriptions?.length ?? 0
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }
  if (count === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <CreditCard className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">还没有订阅</p>
        <Link href="/marketplace" className="btn-primary text-sm inline-block">浏览 Agent 并订阅</Link>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {subscriptions!.map(sub => (
        <div key={sub.subscriptionId.toString()} className="glass-card glass-card-hover p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-green-400/10 flex items-center justify-center flex-shrink-0">
                <CreditCard className="w-4 h-4 text-green-400" />
              </div>
              <div className="min-w-0">
                <div className="font-medium text-sm truncate">{agentName(Number(sub.agentId))}</div>
                <div className="text-xs text-text-muted mt-0.5">
                  {Number(sub.totalPaid) > 0 ? `已付 ${(Number(sub.totalPaid) / 1e18).toFixed(4)} OXA` : '订阅'} · 到期 {new Date(Number(sub.endDate) * 1000).toLocaleDateString()}
                </div>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <span className={`text-xs px-2 py-0.5 rounded-full ${sub.isActive ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                {sub.isActive ? '有效' : '已过期'}
              </span>
              <Link href={`/user/chat/${Number(sub.agentId)}`} className="btn-primary text-xs py-1.5 px-3"><MessageSquare className="w-3.5 h-3.5" /> 对话</Link>
            </div>
          </div>
        </div>
      ))}
      <div className="flex justify-center">
        <Link href="/user/subscriptions" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
          管理订阅 <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
