// ---------------------------------------------------------------------------
// AgentX — useSchedules Hook（用户定时任务列表）
// ---------------------------------------------------------------------------
// 封装 GET /api/v1/schedules（access_token），供 Agent 面板 / 定时任务页复用。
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

  return { schedules, loading, error, reload: load }
}
