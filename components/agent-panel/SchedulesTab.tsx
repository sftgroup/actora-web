'use client'

// ---------------------------------------------------------------------------
// Agent 面板 · 定时任务板块（C-5 站内管理）
// ---------------------------------------------------------------------------
// 复用 useSchedules（list/create/toggle/remove）在面板内直接完成
// 创建、启停、删除定时任务，无需跳转独立页面。
// ---------------------------------------------------------------------------

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CalendarClock, Loader2, Plus, Play, Pause, Trash2, X } from 'lucide-react'
import type { ScheduleRow } from '@/hooks/user/useSchedules'
import type { AgentInfo } from '@/hooks/aimarket/useAgentRegistry'
import { fmtDate, type AgentNameFn } from './shared'

const fmtInterval = (sec: number | null) => {
  if (!sec) return '—'
  if (sec % 86400 === 0) return `${sec / 86400} 天`
  if (sec % 3600 === 0) return `${sec / 3600} 小时`
  return `${sec} 秒`
}

export default function SchedulesTab({ schedules, loading, error, agentName, agents, create, toggle, remove }: {
  schedules: ScheduleRow[]
  loading: boolean
  error: string | null
  agentName: AgentNameFn
  agents: AgentInfo[]
  create: (params: {
    agentId: number
    title?: string | null
    message: string
    scheduleType: 'one_time' | 'interval'
    runAt?: string
    intervalSeconds?: number
  }) => Promise<void>
  toggle: (scheduleId: number, enabled: boolean) => Promise<void>
  remove: (scheduleId: number) => Promise<void>
}) {
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [form, setForm] = useState({
    agentId: '', title: '', message: '', scheduleType: 'one_time' as 'one_time' | 'interval',
    runAt: '', intervalSeconds: '3600',
  })

  const agentOptions = useMemo(
    () => agents.map(a => ({ id: a.id, name: a.metadata?.name || a.name || `Agent #${a.id}` })),
    [agents],
  )

  const handleCreate = async () => {
    const agentId = Number(form.agentId)
    if (!agentId || !form.message.trim()) { setActionError('请选择 Agent 并填写任务消息'); return }
    setBusy(true); setActionError(null)
    try {
      await create({
        agentId,
        title: form.title || null,
        message: form.message.trim(),
        scheduleType: form.scheduleType,
        runAt: form.scheduleType === 'one_time' ? new Date(form.runAt).toISOString() : undefined,
        intervalSeconds: form.scheduleType === 'interval' ? Number(form.intervalSeconds) : undefined,
      })
      setShowForm(false)
      setForm({ agentId: '', title: '', message: '', scheduleType: 'one_time', runAt: '', intervalSeconds: '3600' })
    } catch (e: any) { setActionError(e.message || '创建失败') }
    finally { setBusy(false) }
  }

  const handleToggle = async (s: ScheduleRow) => {
    setBusy(true); setActionError(null)
    try { await toggle(s.id, !s.enabled) } catch (e: any) { setActionError(e.message || '操作失败') }
    finally { setBusy(false) }
  }

  const handleRemove = async (s: ScheduleRow) => {
    if (!window.confirm(`删除定时任务「${s.title || `#${s.id}`}」？运行历史将保留。`)) return
    setBusy(true); setActionError(null)
    try { await remove(s.id) } catch (e: any) { setActionError(e.message || '删除失败') }
    finally { setBusy(false) }
  }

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-text-muted">到点自动创建并执行对话任务，面板内可直接管理</p>
        <button onClick={() => setShowForm(v => !v)} className="btn-primary text-sm py-2">
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {showForm ? '收起' : '新建定时任务'}
        </button>
      </div>

      {actionError && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">{actionError}</div>
      )}

      {showForm && (
        <div className="glass-card p-5 space-y-4">
          <h2 className="font-semibold text-sm">新建定时任务</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs text-text-muted">Agent（必填）
              <select
                value={form.agentId}
                onChange={e => setForm({ ...form, agentId: e.target.value })}
                className="input"
              >
                <option value="">选择一个 Agent</option>
                {agentOptions.map(a => <option key={a.id} value={a.id}>{a.name} (#{a.id})</option>)}
              </select>
            </label>
            <label className="text-xs text-text-muted">标题
              <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="可选" className="input" />
            </label>
            <label className="text-xs text-text-muted sm:col-span-2">任务消息（必填，到点后作为任务内容执行）
              <textarea
                value={form.message}
                onChange={e => setForm({ ...form, message: e.target.value })}
                placeholder="例如：请生成今日市场行情摘要"
                className="input min-h-[70px]"
              />
            </label>
            <label className="text-xs text-text-muted">类型
              <select
                value={form.scheduleType}
                onChange={e => setForm({ ...form, scheduleType: e.target.value as 'one_time' | 'interval' })}
                className="input"
              >
                <option value="one_time">一次性</option>
                <option value="interval">周期（间隔）</option>
              </select>
            </label>
            {form.scheduleType === 'one_time' ? (
              <label className="text-xs text-text-muted">执行时间
                <input type="datetime-local" value={form.runAt} onChange={e => setForm({ ...form, runAt: e.target.value })} className="input" />
              </label>
            ) : (
              <label className="text-xs text-text-muted">间隔（秒，≥60）
                <input type="number" value={form.intervalSeconds} onChange={e => setForm({ ...form, intervalSeconds: e.target.value })} className="input" />
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowForm(false)} className="btn-secondary text-sm py-2">取消</button>
            <button onClick={handleCreate} disabled={busy} className="btn-primary text-sm py-2 flex items-center gap-1.5">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} 创建
            </button>
          </div>
        </div>
      )}

      {schedules.length === 0 ? (
        <div className="text-center py-16 glass-card">
          <CalendarClock className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
          <p className="text-text-secondary mb-4">还没有定时任务</p>
          <button onClick={() => setShowForm(true)} className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> 新建定时任务</button>
        </div>
      ) : (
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
                      Agent: {agentName(s.agent_id)} · {s.schedule_type === 'interval'
                        ? `每 ${fmtInterval(s.interval_seconds)}`
                        : `一次 ${fmtDate(s.run_at)}`}
                      {s.next_run_at && <span className="ml-2">下次: {fmtDate(s.next_run_at)}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${s.enabled ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                    {s.enabled ? '已启用' : '已停用'}
                  </span>
                  <button
                    onClick={() => handleToggle(s)}
                    disabled={busy}
                    title={s.enabled ? '停用' : '启用'}
                    className="p-2 rounded-lg hover:bg-white/5 text-text-muted hover:text-text-primary transition-colors disabled:opacity-30"
                  >
                    {s.enabled ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => handleRemove(s)}
                    disabled={busy}
                    title="删除"
                    className="p-2 rounded-lg hover:bg-red-500/10 text-text-muted hover:text-red-400 transition-colors disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
          <div className="flex justify-center">
            <Link href="/user/schedules" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
              高级管理（运行历史） <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
