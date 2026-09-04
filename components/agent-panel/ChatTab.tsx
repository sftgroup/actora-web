'use client'

import Link from 'next/link'
import { ArrowRight, Loader2, MessageSquare } from 'lucide-react'
import type { SessionSummary } from '@/hooks/user/useSessionHistory'
import { fmtDate, type AgentNameFn } from './shared'

/** 对话板块：最近会话列表。 */
export default function ChatTab({ sessions, loading, agentName }: {
  sessions: SessionSummary[]
  loading: boolean
  agentName: AgentNameFn
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }
  if (sessions.length === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <MessageSquare className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">还没有对话记录</p>
        <Link href="/user/chat" className="btn-primary text-sm inline-block"><MessageSquare className="w-4 h-4" /> 开始新对话</Link>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {sessions.slice(0, 10).map(s => (
        <Link key={String(s.session_id)} href={`/user/chat/${s.agent_id}`} className="glass-card glass-card-hover p-4 block">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center flex-shrink-0">
                <MessageSquare className="w-4 h-4 text-accent-cyan" />
              </div>
              <div className="min-w-0">
                <div className="font-medium text-sm truncate">{agentName(s.agent_id)}</div>
                <div className="text-xs text-text-muted mt-0.5">会话 #{String(s.session_id)} · {Number(s.event_count)} 事件</div>
              </div>
            </div>
            <span className="text-xs text-text-muted shrink-0">{fmtDate(s.last_event_at)}</span>
          </div>
        </Link>
      ))}
      <div className="flex justify-center">
        <Link href="/user/chat/history" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
          全部会话 <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
