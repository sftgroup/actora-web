// ---------------------------------------------------------------------------
// Actora — useSchedules Hook（用户定时任务 CRUD）
// ---------------------------------------------------------------------------
// 封装 /api/v1/schedules（access_token）：
//   list / create / toggle(enabled) / remove，供 Agent 面板 / 定时任务页复用。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import { GATEWAY_URL } from '@/lib/gateway'

export interface ScheduleRow {
  id: number
  agent_id: number | null
  title: string | null
  message: string
  schedule_type: string
  next_run_at: string | null
  run_at: string | null
  interval_seconds: number | null
  enabled: boolean
  /** /api/v1/schedules 列表附带的管理字段（运行历史统计等）。 */
  timezone?: string | null
  created_at?: string | null
  run_count?: number
  failed_count?: number
}

export function useSchedules(accessToken: string | null) {
  const [schedules, setSchedules] = useState<ScheduleRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/schedules`, { headers: { Authorization: `Bearer ${accessToken}` } })
      const data = await res.json() as { schedules?: ScheduleRow[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'Load failed')
      setSchedules(data.schedules ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => { load() }, [load])

  /** 创建定时任务（one_time 需 runAt ISO；interval 需 intervalSeconds）。 */
  const create = useCallback(async (params: {
    agentId: number
    title?: string | null
    message: string
    scheduleType: 'one_time' | 'interval'
    runAt?: string
    intervalSeconds?: number
  }) => {
    const body: Record<string, unknown> = {
      agentId: params.agentId,
      title: params.title ?? null,
      message: params.message,
      scheduleType: params.scheduleType,
      timezone: 'UTC',
    }
    if (params.scheduleType === 'one_time') body.runAt = params.runAt
    else body.intervalSeconds = params.intervalSeconds
    const res = await fetch(`${GATEWAY_URL}/api/v1/schedules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body),
    })
    const data = await res.json() as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Create failed')
    await load()
  }, [accessToken, load])

  /** 启停切换。 */
  const toggle = useCallback(async (scheduleId: number, enabled: boolean) => {
    const res = await fetch(`${GATEWAY_URL}/api/v1/schedules/${scheduleId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ enabled }),
    })
    const data = await res.json() as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Update failed')
    await load()
  }, [accessToken, load])

  /** 删除定时任务。 */
  const remove = useCallback(async (scheduleId: number) => {
    const res = await fetch(`${GATEWAY_URL}/api/v1/schedules/${scheduleId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const data = await res.json() as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Delete failed')
    await load()
  }, [accessToken, load])

  return { schedules, loading, error, reload: load, create, toggle, remove }
}
