// ---------------------------------------------------------------------------
// Actora — SpendApprovalsCard
// ---------------------------------------------------------------------------
// 花费策略的超额审批队列（后端 GET /api/v1/spend-policy/approvals）。
// `/agent/runs` 等入口返回 402 APPROVAL_REQUIRED + approvalId 时，用户在此
// 批准或拒绝；处理完下一次调用即可继续。没有待审批项时整卡不渲染。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatEther } from 'viem'
import { gatewayFetchAuthed } from '@/lib/gateway'

interface SpendApproval {
  id: number
  chain: string
  target: string
  amount_wei: string
  target_agent_id: number | null
  ref_id: string | null
  reason: string
  requested_at: string
}

function formatAmount(wei: string): string {
  try {
    const value = formatEther(BigInt(wei))
    return value.length > 12 ? value.slice(0, 12) : value
  } catch {
    return wei
  }
}

export function SpendApprovalsCard({ accessToken }: { accessToken: string }) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<SpendApproval[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await gatewayFetchAuthed('/api/v1/spend-policy/approvals?status=pending', { token: accessToken })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = (await res.json()) as { approvals?: SpendApproval[] }
    setRows(data.approvals ?? [])
  }, [accessToken])

  useEffect(() => {
    let cancelled = false
    load()
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [load])

  async function decide(id: number, decision: 'approve' | 'reject') {
    setBusyId(id)
    setError(null)
    try {
      const res = await gatewayFetchAuthed(`/api/v1/spend-policy/approvals/${id}/decide`, {
        method: 'POST',
        token: accessToken,
        body: { decision },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setRows(prev => prev.filter(row => row.id !== id))
    } catch {
      setError(t('billing.approvalFailed'))
    } finally {
      setBusyId(null)
    }
  }

  // 无待审批项时不占版面。
  if (loading || rows.length === 0) return null

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div>
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-accent-cyan" /> {t('billing.approvalsTitle')}
        </h3>
        <p className="text-xs text-text-muted mt-1">{t('billing.approvalsDesc')}</p>
      </div>

      <div className="space-y-2">
        {rows.map(row => (
          <div key={row.id} className="rounded-xl bg-white/5 p-3 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm">
                  {row.target_agent_id !== null
                    ? t('billing.approvalAgent', { id: row.target_agent_id })
                    : row.target}
                </div>
                <div className="text-[11px] text-text-muted mt-0.5 break-all">{row.reason}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-sm text-text-primary">{formatAmount(row.amount_wei)}</div>
                <div className="text-[11px] text-text-muted uppercase">{row.chain}</div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => decide(row.id, 'reject')}
                disabled={busyId === row.id}
                className="px-3 py-1.5 rounded-lg text-xs border border-white/10 text-text-secondary hover:text-text-primary hover:border-white/20 transition-colors disabled:opacity-50 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> {t('billing.approvalReject')}
              </button>
              <button
                type="button"
                onClick={() => decide(row.id, 'approve')}
                disabled={busyId === row.id}
                className="px-3 py-1.5 rounded-lg text-xs bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/30 hover:bg-accent-cyan/25 transition-colors disabled:opacity-50 flex items-center gap-1"
              >
                {busyId === row.id
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Check className="w-3.5 h-3.5" />}
                {t('billing.approvalApprove')}
              </button>
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
