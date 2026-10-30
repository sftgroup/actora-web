// Entitlements Tab（073 写入口 / 078 次数配额）
// ---------------------------------------------------------------------------
// 平台侧调用权的运营面：按 chain / agentId / subject / source 查询，单条或批量
// 发放（含次数配额），以及按行撤销。
//
// 口径：这里只管**平台自己发放**的调用权；链上订阅仍由 agent-access 实时读链，
// 不落本表。quota 留空 = 不限次，0 = 发放即用尽。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Loader2, Plus, RefreshCw, Search } from 'lucide-react'
import { GATEWAY } from './shared'

const CHAINS = ['central', 'bsc', 'ethereum', 'base'] as const
const SOURCES = ['central_plan', 'x402_per_call', 'free_quota', 'manual'] as const

interface EntitlementRow {
  id: string
  chain: string
  agent_id: number
  subject: string
  source: string
  reference: string
  expires_at: string | null
  revoked_at: string | null
  quota: number | null
  used: number
}

interface EntitlementsTabProps {
  headers: Record<string, string>
}

function fmtTime(value: string | null): string {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString()
}

export default function EntitlementsTab({ headers }: EntitlementsTabProps) {
  const { t } = useTranslation()

  // 查询条件
  const [chain, setChain] = useState<string>('central')
  const [agentId, setAgentId] = useState('')
  const [subject, setSubject] = useState('')
  const [source, setSource] = useState('')
  const [activeOnly, setActiveOnly] = useState(true)

  const [rows, setRows] = useState<EntitlementRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 发放表单
  const [gSource, setGSource] = useState<string>('free_quota')
  const [gSubjects, setGSubjects] = useState('')
  const [gQuota, setGQuota] = useState('')
  const [gExpires, setGExpires] = useState('')
  const [gReference, setGReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (chain) params.set('chain', chain)
      if (agentId.trim()) params.set('agentId', agentId.trim())
      if (subject.trim()) params.set('subject', subject.trim())
      if (source) params.set('source', source)
      if (activeOnly) params.set('activeOnly', 'true')
      const res = await fetch(`${GATEWAY}/api/v1/admin/entitlements?${params.toString()}`, { headers })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          typeof (body as { error?: unknown }).error === 'string'
            ? String((body as { error: string }).error)
            : `HTTP_${res.status}`,
        )
      }
      setRows(((body as { entitlements?: EntitlementRow[] }).entitlements ?? []))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminEntitlements.errNetwork'))
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [chain, agentId, subject, source, activeOnly, headers, t])

  useEffect(() => {
    void load()
  }, [load])

  const grant = async () => {
    setNotice(null)
    const id = Number(agentId)
    if (!Number.isSafeInteger(id)) {
      setError(t('adminEntitlements.errAgentId'))
      return
    }
    const subjects = gSubjects.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    if (subjects.length === 0) {
      setError(t('adminEntitlements.errSubjects'))
      return
    }

    setBusy(true)
    setError(null)
    try {
      const body: Record<string, unknown> = { chain, agentId: id, source: gSource, subjects }
      if (gReference.trim()) body.reference = gReference.trim()
      if (gQuota.trim() !== '') body.quota = Number(gQuota)
      if (gExpires) body.expiresAt = new Date(gExpires).toISOString()

      const res = await fetch(`${GATEWAY}/api/v1/admin/entitlements`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          typeof (data as { error?: unknown }).error === 'string'
            ? String((data as { error: string }).error)
            : `HTTP_${res.status}`,
        )
      }
      const granted = ((data as { granted?: string[] }).granted ?? []).length
      setNotice(t('adminEntitlements.granted', { count: granted }))
      setGSubjects('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminEntitlements.errNetwork'))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (row: EntitlementRow) => {
    setNotice(null)
    setError(null)
    setBusy(true)
    try {
      const res = await fetch(`${GATEWAY}/api/v1/admin/entitlements/revoke`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          chain: row.chain,
          agentId: row.agent_id,
          subject: row.subject,
          source: row.source,
          reference: row.reference,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(
          typeof (data as { error?: unknown }).error === 'string'
            ? String((data as { error: string }).error)
            : `HTTP_${res.status}`,
        )
      }
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminEntitlements.errNetwork'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 space-y-3">
        <h2 className="font-semibold text-sm">{t('adminEntitlements.title')}</h2>
        <p className="text-xs text-text-muted">{t('adminEntitlements.subtitle')}</p>

        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.chain')}</span>
            <select value={chain} onChange={(e) => setChain(e.target.value)}
              className="mt-1 block rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary">
              {CHAINS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.agentId')}</span>
            <input value={agentId} onChange={(e) => setAgentId(e.target.value)} placeholder="9"
              className="mt-1 block w-24 rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary" />
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.subject')}</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="0x…"
              className="mt-1 block w-56 rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary" />
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.source')}</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}
              className="mt-1 block rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary">
              <option value="">{t('adminEntitlements.anySource')}</option>
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 pb-1.5">
            <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
            <span className="text-text-muted">{t('adminEntitlements.activeOnly')}</span>
          </label>
          <button onClick={() => void load()} disabled={loading}
            className="text-xs px-3 py-1.5 rounded-lg bg-white/5 text-text-secondary hover:bg-white/10 flex items-center gap-1 disabled:opacity-50">
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            {t('adminEntitlements.search')}
          </button>
          <button onClick={() => void load()} disabled={loading}
            className="text-xs px-2 py-1.5 rounded-lg bg-white/5 text-text-muted hover:bg-white/10 flex items-center gap-1 disabled:opacity-50">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {error && <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2">{error}</div>}
        {notice && <div className="text-xs text-green-400 bg-green-500/10 border border-green-500/20 rounded-lg p-2">{notice}</div>}

        {loading ? (
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-text-muted" />
        ) : rows.length === 0 ? (
          <p className="text-xs text-text-muted">{t('adminEntitlements.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-text-muted">
                <tr className="border-b border-white/5">
                  <th className="text-left py-1.5 pr-2">{t('adminEntitlements.subject')}</th>
                  <th className="text-left py-1.5 pr-2">{t('adminEntitlements.source')}</th>
                  <th className="text-left py-1.5 pr-2">{t('adminEntitlements.quota')}</th>
                  <th className="text-left py-1.5 pr-2">{t('adminEntitlements.expiresAt')}</th>
                  <th className="text-left py-1.5 pr-2">{t('adminEntitlements.status')}</th>
                  <th className="text-right py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const revoked = Boolean(row.revoked_at)
                  return (
                    <tr key={row.id} className="border-b border-white/5">
                      <td className="py-1.5 pr-2 font-mono">{row.subject}</td>
                      <td className="py-1.5 pr-2">{row.source}</td>
                      <td className="py-1.5 pr-2">
                        {row.quota === null
                          ? t('adminEntitlements.unlimited')
                          : `${row.used} / ${row.quota}`}
                      </td>
                      <td className="py-1.5 pr-2 text-text-muted">{fmtTime(row.expires_at)}</td>
                      <td className="py-1.5 pr-2">
                        <span className={revoked ? 'text-text-muted' : 'text-green-400'}>
                          {revoked ? t('adminEntitlements.revoked') : t('adminEntitlements.active')}
                        </span>
                      </td>
                      <td className="py-1.5 text-right">
                        {!revoked && (
                          <button onClick={() => void revoke(row)} disabled={busy}
                            className="text-xs px-2 py-1 rounded bg-red-400/10 text-red-400 hover:bg-red-400/20 inline-flex items-center gap-1 disabled:opacity-50">
                            <Ban className="w-3 h-3" /> {t('adminEntitlements.revoke')}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="glass-card p-4 space-y-3">
        <h2 className="font-semibold text-sm">{t('adminEntitlements.grantTitle')}</h2>
        <p className="text-xs text-text-muted">{t('adminEntitlements.grantHint')}</p>

        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.source')}</span>
            <select value={gSource} onChange={(e) => setGSource(e.target.value)}
              className="mt-1 block rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary">
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.quota')}</span>
            <input value={gQuota} onChange={(e) => setGQuota(e.target.value)} placeholder="20"
              className="mt-1 block w-24 rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary" />
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.expiresAt')}</span>
            <input type="datetime-local" value={gExpires} onChange={(e) => setGExpires(e.target.value)}
              className="mt-1 block rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary" />
          </label>
          <label className="block">
            <span className="text-text-muted">{t('adminEntitlements.reference')}</span>
            <input value={gReference} onChange={(e) => setGReference(e.target.value)} placeholder="batch-1"
              className="mt-1 block w-40 rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary" />
          </label>
        </div>

        <label className="block text-xs">
          <span className="text-text-muted">{t('adminEntitlements.subjects')}</span>
          <textarea value={gSubjects} onChange={(e) => setGSubjects(e.target.value)} rows={3}
            placeholder="0xabc…\n0xdef…"
            className="mt-1 w-full rounded-lg bg-black/40 border border-white/10 px-2 py-1.5 text-text-primary resize-none" />
        </label>

        <button onClick={() => void grant()} disabled={busy}
          className="text-xs px-3 py-1.5 rounded-lg bg-accent-cyan/10 text-accent-cyan hover:bg-accent-cyan/20 flex items-center gap-1 disabled:opacity-50">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          {t('adminEntitlements.grant')}
        </button>
        <p className="text-xs text-text-muted">{t('adminEntitlements.quotaHint')}</p>
      </div>
    </div>
  )
}
