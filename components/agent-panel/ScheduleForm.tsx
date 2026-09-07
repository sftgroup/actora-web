// ---------------------------------------------------------------------------
// Actora — ScheduleForm（定时任务创建表单 · 共享）
// ---------------------------------------------------------------------------
// Agent 面板（SchedulesTab，Agent 下拉选择）与 /user/schedules 页（Agent ID
// 数字输入）共用的新建定时任务表单：标题/消息/类型/时间字段 + 提交 body 构造。
// 内部维护表单状态与校验；提交参数与 useSchedules.create 完全一致。
// ---------------------------------------------------------------------------

'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus } from 'lucide-react'
import type { AgentInfo } from '@/hooks/aimarket/useAgentRegistry'

export interface ScheduleSubmitParams {
  agentId: number
  title: string | null
  message: string
  scheduleType: 'one_time' | 'interval'
  runAt?: string
  intervalSeconds?: number
}

export default function ScheduleForm({ agents, busy, onSubmit, onCancel }: {
  /** 传入则 Agent 用下拉选择；缺省为自由输入 Agent ID。 */
  agents?: AgentInfo[]
  busy?: boolean
  onSubmit: (params: ScheduleSubmitParams) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [agentId, setAgentId] = useState('')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [scheduleType, setScheduleType] = useState<'one_time' | 'interval'>('one_time')
  const [runAt, setRunAt] = useState('')
  const [intervalSeconds, setIntervalSeconds] = useState('3600')
  const [error, setError] = useState<string | null>(null)

  const agentOptions = useMemo(
    () => (agents ?? []).map(a => ({ id: a.id, name: a.metadata?.name || a.name || `Agent #${a.id}` })),
    [agents],
  )

  const submit = () => {
    const id = Number(agentId)
    if (!id || !message.trim()) {
      setError(agents ? t('scheduleForm.selectAgentError') : t('scheduleForm.requiredError'))
      return
    }
    setError(null)
    onSubmit({
      agentId: id,
      title: title || null,
      message: message.trim(),
      scheduleType,
      runAt: scheduleType === 'one_time' ? new Date(runAt).toISOString() : undefined,
      intervalSeconds: scheduleType === 'interval' ? Number(intervalSeconds) : undefined,
    })
  }

  return (
    <div className="glass-card p-5 space-y-4">
      <h2 className="font-semibold text-sm">{t('scheduleForm.createTitle')}</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-xs text-text-muted">{t('scheduleForm.agentLabel')}
          {agents ? (
            <select value={agentId} onChange={e => setAgentId(e.target.value)} className="input">
              <option value="">{t('scheduleForm.selectAgent')}</option>
              {agentOptions.map(a => <option key={a.id} value={a.id}>{a.name} (#{a.id})</option>)}
            </select>
          ) : (
            <input value={agentId} onChange={e => setAgentId(e.target.value)}
              placeholder={t('scheduleForm.agentIdPlaceholder')} className="input" type="number" />
          )}
        </label>
        <label className="text-xs text-text-muted">{t('scheduleForm.titleLabel')}
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('scheduleForm.optional')} className="input" />
        </label>
        <label className="text-xs text-text-muted sm:col-span-2">{t('scheduleForm.messageLabel')}
          <textarea value={message} onChange={e => setMessage(e.target.value)}
            placeholder={t('scheduleForm.messagePlaceholder')} className="input min-h-[70px]" />
        </label>
        <label className="text-xs text-text-muted">{t('scheduleForm.typeLabel')}
          <select value={scheduleType} onChange={e => setScheduleType(e.target.value as 'one_time' | 'interval')} className="input">
            <option value="one_time">{t('scheduleForm.oneTime')}</option>
            <option value="interval">{t('scheduleForm.interval')}</option>
          </select>
        </label>
        {scheduleType === 'one_time' ? (
          <label className="text-xs text-text-muted">{t('scheduleForm.runAtLabel')}
            <input type="datetime-local" value={runAt} onChange={e => setRunAt(e.target.value)} className="input" />
          </label>
        ) : (
          <label className="text-xs text-text-muted">{t('scheduleForm.intervalLabel')}
            <input type="number" value={intervalSeconds} onChange={e => setIntervalSeconds(e.target.value)} className="input" />
          </label>
        )}
      </div>
      {error && <div className="text-xs text-red-400">{error}</div>}
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="btn-secondary text-sm py-2">{t('scheduleForm.cancel')}</button>
        <button onClick={submit} disabled={busy} className="btn-primary text-sm py-2 flex items-center gap-1.5">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {t('scheduleForm.create')}
        </button>
      </div>
    </div>
  )
}
