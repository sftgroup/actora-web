'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { Brain, KeyRound, Loader2, MessageSquare, Plus } from 'lucide-react'
import type { AgentInfo } from '@/hooks/aimarket/useAgentRegistry'

/** 我的 Agent 板块：自有 Agent 列表（查看/对话/配置支付钱包）。 */
export default function MyAgentsTab({ agents, loading }: { agents: AgentInfo[]; loading: boolean }) {
  const { t } = useTranslation()
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }
  if (agents.length === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">{t('myAgentsTab.noOwnAgents')}</p>
        <Link href="/studio" className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> {t('myAgentsTab.createFirst')}</Link>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {agents.map(a => (
        <div key={a.id} className="glass-card glass-card-hover p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex gap-3 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                <Brain className="w-5 h-5 text-accent-purple" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{a.metadata?.name || `Agent #${a.id}`}</div>
                <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{a.metadata?.description}</p>
              </div>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Link href={`/marketplace/agent/${a.id}`} className="btn-secondary text-xs py-1.5 px-3">{t('myAgentsTab.view')}</Link>
              <Link href={`/user/chat/${a.id}`} className="btn-primary text-xs py-1.5 px-3"><MessageSquare className="w-3.5 h-3.5" /> {t('myAgentsTab.chat')}</Link>
            </div>
          </div>
        </div>
      ))}
      <div className="flex justify-center gap-3 pt-2">
        <Link href="/user/agent-wallets" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5" /> {t('myAgentsTab.configureWallet')}
        </Link>
      </div>
    </div>
  )
}
