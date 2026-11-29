// ---------------------------------------------------------------------------
// Actora — X402QuotaCard (P2 2026-11-11)
// ---------------------------------------------------------------------------
// 展示本租户本月的 x402 代播结算额度（套餐额度或管理员覆盖）、已用/剩余次数
// 与最近结算记录。数据来自 GET /api/v1/tenant/x402-quota，与 gate 扣减同口径。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gauge, Loader2 } from 'lucide-react'
import { gatewayFetchAuthed } from '@/lib/gateway'
import { shortAddress } from '@/lib/format'

interface SettlementEvent {
  agent_id: number
  chain: string
  tx_hash: string
  payer: string
  pay_to: string
  amount_wei: string
  kind: string
  created_at: string
}

interface X402Quota {
  metered: boolean
  period_start: string | null
  included: number
  used: number
  reserved: number
  remaining: number
  usage_percent: number
  source: 'plan' | 'override' | 'none'
  recent: SettlementEvent[]
}

export function X402QuotaCard({ accessToken }: { accessToken: string }) {
  const { t } = useTranslation()
  const [quota, setQuota] = useState<X402Quota | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    gatewayFetchAuthed('/api/v1/tenant/x402-quota', { token: accessToken })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: X402Quota | null) => { if (!cancelled) setQuota(d) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [accessToken])

  const pct = quota?.usage_percent ?? 0
  const barColor = pct >= 90 ? 'bg-red-400' : pct >= 70 ? 'bg-yellow-400' : 'bg-accent-cyan'

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Gauge className="w-4 h-4 text-accent-cyan" /> {t('billing.x402QuotaTitle')}
        </h3>
        {quota?.metered && (
          <span className="text-[11px] px-2 py-0.5 rounded-full border bg-accent-purple/10 text-accent-purple border-accent-purple/20">
            {quota.source === 'override' ? t('billing.x402QuotaOverride') : t('billing.x402QuotaPlan')}
          </span>
        )}
      </div>

      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin mx-auto text-text-muted" />
      ) : !quota?.metered ? (
        <p className="text-sm text-text-muted">{t('billing.x402QuotaUnmetered')}</p>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="flex justify-between text-xs text-text-muted mb-1.5">
              <span>{t('billing.x402QuotaUsage', { used: quota.used.toLocaleString(), included: quota.included.toLocaleString() })}</span>
              <span className="font-mono text-text-primary">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/5 overflow-hidden">
              <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.x402QuotaRemainingLabel')}</div>
              <div className="font-mono text-lg text-text-primary mt-1">{quota.remaining.toLocaleString()}</div>
              {quota.reserved > 0 && (
                <div className="text-[11px] text-text-muted mt-0.5">
                  {t('billing.x402QuotaReserved', { count: quota.reserved })}
                </div>
              )}
            </div>
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.x402QuotaPeriodLabel')}</div>
              <div className="font-mono text-sm text-text-primary mt-1">{quota.period_start ?? '—'}</div>
              <div className="text-[11px] text-text-muted mt-0.5">UTC</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-text-muted">{t('billing.x402QuotaRecent')}</div>
            {quota.recent.length === 0 ? (
              <div className="text-xs text-text-muted">{t('billing.x402QuotaEmpty')}</div>
            ) : (
              <ul className="space-y-1.5">
                {quota.recent.slice(0, 5).map((e) => (
                  <li key={e.tx_hash} className="flex items-center justify-between text-[11px] text-text-muted">
                    <span className="flex items-center gap-2">
                      <span className="uppercase text-text-secondary">{e.chain}</span>
                      <span className="font-mono">{shortAddress(e.payer)}</span>
                    </span>
                    <span className="font-mono">{e.tx_hash.slice(0, 10)}…</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
