// app/user/chat/history/page.tsx — Session History
// Recent chat sessions across your agents, sourced from Gateway traces
// (GET /api/v1/traces/sessions?limit=50, tenant-scoped, JWT Bearer).
'use client'

import { AppLayout } from '@/components/layout/AppLayout'
import { useSessionHistory } from '@/hooks/user/useSessionHistory'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useAccount } from 'wagmi'
import { useMemo } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { History, Clock, Activity, ArrowRight, Loader2, AlertTriangle } from 'lucide-react'

export default function SessionHistoryPage() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const { sessions, isLoading } = useSessionHistory(50)
  const { agents, isLoading: loadingAgents } = useAgentRegistry(200)

  // Resolve agent_id → display name via the registry (avoids N detail queries).
  const agentMap = useMemo(() => {
    const map = new Map<number, { name: string; description: string }>()
    for (const a of agents) {
      map.set(a.id, { name: a.name || a.metadata?.name || '', description: a.description || '' })
    }
    return map
  }, [agents])

  if (!isConnected) {
    return (
      <AppLayout>
        <div className="max-w-4xl mx-auto text-center py-20">
          <AlertTriangle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
          <h2 className="heading-md mb-3">{t('userChatHistory.connectWallet')}</h2>
          <p className="body text-text-muted">{t('userChatHistory.connectHint')}</p>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-6">
        <div>
          <h1 className="heading-md flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center">
              <History className="w-5 h-5 text-accent-purple" />
            </div>
            {t('userChatHistory.title')}
          </h1>
          <p className="body text-text-secondary mt-1">{t('userChatHistory.subtitle')}</p>
        </div>

        {isLoading || loadingAgents ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-text-muted animate-spin" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-16 glass-card">
            <History className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
            <h3 className="font-semibold mb-1">{t('userChatHistory.empty')}</h3>
            <p className="body text-text-muted mb-4">
              {t('userChatHistory.emptyHint')}
            </p>
            <Link href="/user/chat" className="btn-primary text-sm inline-block">{t('userChatHistory.startChat')}</Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sessions.map(s => {
              const agent = agentMap.get(Number(s.agent_id))
              const agentName = agent?.name || t('userChatHistory.agentNumber', { id: s.agent_id })
              return (
                <Link key={`${s.session_id}-${s.agent_id}`} href={`/user/chat/${s.agent_id}`} className="glass-card-hover p-5 rounded-xl group">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                      <History className="w-5 h-5 text-accent-purple" />
                    </div>
                  </div>
                  <h3 className="font-semibold truncate mb-1">{agentName}</h3>
                  <p className="text-xs text-text-muted mb-4 min-h-[2rem] truncate">
                    {agent?.description || t('userChatHistory.noDescription')}
                  </p>
                  <div className="flex items-center justify-between text-xs text-text-muted">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(s.last_event_at).toLocaleString()}
                    </span>
                    <span className="flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5" />
                      {Number(s.event_count)} {t('userChatHistory.events')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-accent-purple group-hover:gap-2 transition-all mt-3">
                    {t('userChatHistory.resume')} <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
