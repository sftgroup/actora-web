'use client'

import Link from 'next/link'
import { ArrowRight, CalendarClock, Loader2, Plus } from 'lucide-react'
import type { ScheduleRow } from '@/hooks/user/useSchedules'
import { fmtDate, type AgentNameFn } from './shared'

/** 定时任务板块：任务列表 + 启用状态。 */
export default function SchedulesTab({ schedules, loading, error, agentName }: {
  schedules: ScheduleRow[]
  loading: boolean
  error: string | null
  agentName: AgentNameFn
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }
  if (error) {
    return (
      <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">{error}</div>
    )
  }
  if (schedules.length === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <CalendarClock className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">还没有定时任务</p>
        <Link href="/user/schedules" className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> 新建定时任务</Link>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {schedules.map(s => (
        <div key={s.id} className="glass-card glass-card-hover p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-yellow-400/10 flex items-center justify-center flex-shrink-0">
                <CalendarClock className="w-4 h-4 text-yellow-400" />
              </div>
              <div className="min-w-0">
                <div className="font-medium text-sm truncate">{s.title || `定时任务 #${s.id}`}</div>
                <div className="text-xs text-text-muted line-clamp-1 mt-0.5">
                  Agent: {agentName(s.agent_id)} · {s.schedule_type === 'interval' ? `每 ${Math.round((s.interval_seconds || 0) / 3600)} 小时` : `一次 ${fmtDate(s.run_at)}`}
                </div>
              </div>
            </div>
            <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${s.enabled ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
              {s.enabled ? '已启用' : '已停用'}
            </span>
          </div>
        </div>
      ))}
      <div className="flex justify-center">
        <Link href="/user/schedules" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
          管理定时任务 <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
