// hooks/user/useSessionHistory.ts
// Session history from the Gateway traces API (tenant-scoped, requires JWT Bearer).
// Data source: GET /api/v1/traces/sessions?limit=50 (see gateway/src/routes/traces.ts)
'use client'

import { useState, useEffect, useCallback } from 'react'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL_OPTIONAL as gatewayUrl } from '@/lib/gateway'

export interface SessionSummary {
  session_id: string | number
  agent_id: number
  tenant_id: string
  event_count: string | number
  last_event_at: string
  first_event_at: string
}

interface UseSessionHistoryReturn {
  sessions: SessionSummary[]
  isLoading: boolean
  isError: boolean
  error: string | null
  refetch: () => void
}

export function useSessionHistory(limit = 50): UseSessionHistoryReturn {
  const { accessToken, isAuthenticated, isLoading: authLoading } = useGatewayAuth(gatewayUrl)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [isError, setIsError] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!accessToken) return
    setDataLoading(true)
    setIsError(false)
    setError(null)
    try {
      const res = await fetch(`${gatewayUrl}/api/v1/traces/sessions?limit=${limit}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`)
      const data = await res.json()
      setSessions(data.sessions || [])
    } catch (e) {
      setIsError(true)
      setError(e instanceof Error ? e.message : 'Failed to load session history')
    } finally {
      setDataLoading(false)
    }
  }, [gatewayUrl, accessToken, limit])

  useEffect(() => {
    if (isAuthenticated) load()
  }, [isAuthenticated, load])

  return {
    sessions,
    isLoading: authLoading || dataLoading,
    isError,
    error,
    refetch: load,
  }
}
