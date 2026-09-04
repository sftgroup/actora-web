// app/user/schedules/page.tsx — Scheduled Tasks (R10)
// One-time / interval schedules that auto-create a chat task at the due time.
'use client'

import { useState, useCallback } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { CalendarClock, Plus, Trash2, Play, Pause, Loader2, RefreshCw, AlertCircle, ChevronDown, ChevronUp, Clock } from 'lucide-react'
import { useAccount } from 'wagmi'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL_OPTIONAL as GATEWAY } from '@/lib/gateway'
import { useSchedules, type ScheduleRow } from '@/hooks/user/useSchedules'
import ScheduleForm, { type ScheduleSubmitParams } from '@/components/agent-panel/ScheduleForm'

interface Run { id: number; task_id: string | null; status: string; error: string | null; triggered_at: string }

const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleString() : '—'
const fmtInterval = (sec: number | null) => {
  if (!sec) return '—'
  if (sec % 86400 === 0) return `${sec / 86400} 天`
  if (sec % 3600 === 0) return `${sec / 3600} 小时`
  return `${sec} 秒`
}

export default function SchedulesPage() {
  const { isConnected } = useAccount()
  const { accessToken } = useGatewayAuth(GATEWAY)
  const { schedules, loading, error, reload, create, toggle, remove } = useSchedules(accessToken)

  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [runsOpen, setRunsOpen] = useState<number | null>(null)
  const [runs, setRuns] = useState<Record<number, Run[]>>({})
  const [runsLoading, setRunsLoading] = useState<number | null>(null)

  const handleCreate = async (params: ScheduleSubmitParams) => {
    setBusy(true); setActionError(null)
    try { await create(params); setShowForm(false) }
    catch (e: any) { setActionError(e.message || '创建失败') }
    finally { setBusy(false) }
  }

  const handleToggle = async (s: ScheduleRow) => {
    setBusy(true); setActionError(null)
    try { await toggle(s.id, !s.enabled) } catch (e: any) { setActionError(e.message || '操作失败') }
    finally { setBusy(false) }
  }

  const handleRemove = async (s: ScheduleRow) => {
    if (!confirm(`删除定时任务 #${s.id}？运行历史将保留。`)) return
    setBusy(true); setActionError(null)
    try { await remove(s.id) } catch (e: any) { setActionError(e.message || '删除失败') }
    finally { setBusy(false) }
  }

  const fetchRuns = useCallback(async (s: ScheduleRow) => {
    const id = s.id
    if (runsOpen === id) { setRunsOpen(null); return }
    setRunsOpen(id)
    setRunsLoading(id)
    try {
      const r = await fetch(`${GATEWAY}/api/v1/schedules/${id}/runs`, { headers: { Authorization: `Bearer ${accessToken}` } })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Load failed')
      setRuns(prev => ({ ...prev, [id]: d.runs || [] }))
    } catch (e: any) { setActionError(e.message || '加载失败') }
    finally { setRunsLoading(null) }
  }, [accessToken, runsOpen])

  if (!isConnected) {
    return (
      <AppLayout><div className="max-w-4xl mx-auto text-center py-20">
        <AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
        <h2 className="heading-md mb-3">Connect Your Wallet</h2>
        <p className="body text-text-muted">Connect to manage your scheduled tasks.</p>
      </div></AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto py-8 px-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-2"><CalendarClock className="w-6 h-6 text-accent-purple" /> Scheduled Tasks</h1>
            <p className="body text-text-secondary mt-1">到点自动创建并执行聊天任务，无需手动触发</p>
          </div>
          <div className="flex gap-3">
            <button onClick={reload} className="btn-secondary text-sm py-2"><RefreshCw className="w-4 h-4" /> Refresh</button>
            <button onClick={() => setShowForm(!showForm)} className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> New Schedule</button>
          </div>
        </div>

        {(error || actionError) && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">{error || actionError}</div>}

        {showForm && (
          <ScheduleForm
            busy={busy}
            onSubmit={handleCreate}
            onCancel={() => setShowForm(false)}
          />
        )}

        {loading ? (
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-text-muted" />
        ) : schedules.length === 0 ? (
          <div className="glass-card p-10 text-center text-text-muted text-sm">
            <Clock className="w-10 h-10 mx-auto mb-3 opacity-40" />
            暂无定时任务。点击「New Schedule」创建第一个。
          </div>
        ) : (
          <div className="space-y-3">
            {schedules.map(s => (
              <div key={s.id} className="glass-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm">{s.title || `定时任务 #${s.id}`}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md font-medium ${s.enabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/10 text-text-muted'}`}>
                        {s.enabled ? '已启用' : '已停用'}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-text-muted">
                        {s.schedule_type === 'one_time' ? '一次性' : `每 ${fmtInterval(s.interval_seconds)}`}
                      </span>
                      {(s.failed_count ?? 0) > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-red-500/15 text-red-400">{s.failed_count ?? 0} 次失败</span>
                      )}
                    </div>
                    <p className="text-sm text-text-secondary mt-1.5 truncate">{s.message}</p>
                    <div className="text-xs text-text-muted mt-2 space-x-3">
                      <span>Agent #{s.agent_id}</span>
                      <span>下次执行: {fmtDate(s.next_run_at)}</span>
                      <span>已触发 {s.run_count} 次</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button onClick={() => handleToggle(s)} disabled={busy} title={s.enabled ? '停用' : '启用'}
                      className="p-2 rounded-lg hover:bg-white/5 text-text-muted hover:text-text-primary transition-colors">
                      {s.enabled ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <button onClick={() => fetchRuns(s)} title="运行历史"
                      className="p-2 rounded-lg hover:bg-white/5 text-text-muted hover:text-text-primary transition-colors">
                      {runsLoading === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : runsOpen === s.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    <button onClick={() => handleRemove(s)} disabled={busy} title="删除"
                      className="p-2 rounded-lg hover:bg-red-500/10 text-text-muted hover:text-red-400 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {runsOpen === s.id && (
                  <div className="mt-4 border-t border-white/5 pt-3 space-y-1.5">
                    {runsLoading === s.id ? (
                      <Loader2 className="w-4 h-4 animate-spin text-text-muted mx-auto" />
                    ) : (runs[s.id] || []).length === 0 ? (
                      <div className="text-xs text-text-muted text-center py-2">暂无触发记录</div>
                    ) : runs[s.id].map(r => (
                      <div key={r.id} className="flex items-center gap-3 text-xs py-1.5 px-3 rounded-lg bg-white/3">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${r.status === 'triggered' ? 'bg-emerald-400' : 'bg-red-400'}`} />
                        <span className="text-text-secondary">{fmtDate(r.triggered_at)}</span>
                        {r.task_id
                          ? <span className="ml-auto text-text-muted font-mono">task:{r.task_id.slice(0, 12)}</span>
                          : <span className="ml-auto text-red-300">{r.error || r.status}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
