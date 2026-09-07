'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Brain, Loader2 } from 'lucide-react'
import type { AgentInfo } from '@/hooks/aimarket/useAgentRegistry'

/** 市场板块：展示前 9 个 Agent，链接到完整市场。 */
export default function MarketTab({ agents, loading }: { agents: AgentInfo[]; loading: boolean }) {
  const { t } = useTranslation()
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }
  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {agents.slice(0, 9).map(a => (
          <Link key={a.id} href={`/marketplace/agent/${a.id}`} className="glass-card glass-card-hover p-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                <Brain className="w-4.5 h-4.5 text-accent-purple" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{a.metadata?.name || `Agent #${a.id}`}</div>
                <p className="text-xs text-text-muted line-clamp-2 mt-0.5">{a.metadata?.description}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>
      <div className="flex justify-center">
        <Link href="/marketplace" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
          {t('marketTab.browseAll')} <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
