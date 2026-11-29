// Runs Tab — 调用流水（096 agent_runs）
// 与 UsageTab 的区别：这里是每一次调用的生命周期（含 BYOK / 失败原因 / 延迟）。
'use client'

import { useState, useEffect, useCallback, Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Loader2, RefreshCw } from 'lucide-react'
import { GATEWAY } from './shared'

interface RunRow {
  runId: string
  tenantId: string | null
  tenantAddress: string
  subject: string
  endUserId: string | null
  chain: string
  agentId: number | null
  status: 'running' | 'ok' | 'error'
  llmSource: '' | 'platform' | 'byok'
  model: string | null
  promptTokens: number
  completionTokens: number
  totalTokens: number
  toolCalls: number
  latencyMs: number | null
  messageChars: number
  idempotencyKey: string
  error: string
  startedAt: string
  finishedAt: string | null
}

interface Query {
  status: string
  chain: string
  agentId: string
  subject: string
}

const PAGE_SIZE = 50
const CHAINS = ['bsc', 'ethereum', 'base', 'central'] as const

const fmtTime = (s?: string | null) => (s ? new Date(s).toLocaleString() : '—')
const fmtLatency = (ms?: number | null) => (ms === null || ms === undefined ? '—' : `${ms} ms`)
const short = (s: string, head = 8, tail = 4) =>
  s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s

export default function RunsTab({ headers }: { headers: Record<string, string> }) {
  const { t } = useTranslation()
  const [form, setForm] = useState<Query>({ status: '', chain: '', agentId: '', subject: '' })
  const [query, setQuery] = useState<Query>({ status: '', chain: '', agentId: '', subject: '' })
  const [offset, setOffset] = useState(0)
  const [runs, setRuns] = useState<RunRow[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(() => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
    if (query.status) params.set('status', query.status)
    if (query.chain) params.set('chain', query.chain)
    if (query.agentId.trim()) params.set('agentId', query.agentId.trim())
    if (query.subject.trim()) params.set('subject', query.subject.trim())

    setLoading(true)
    setFailed(false)
    globalThis.fetch(`${GATEWAY}/api/v1/admin/runs?${params.toString()}`, { headers })
      .then(r => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then(d => {
        setRuns(Array.isArray(d?.runs) ? d.runs : [])
        setTotal(Number(d?.total ?? 0))
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }, [query, offset, headers])

  useEffect(() => { load() }, [load])

  const applyFilter = () => {
    setOffset(0)
    setQuery({ ...form })
  }
  const resetFilter = () => {
    const empty: Query = { status: '', chain: '', agentId: '', subject: '' }
    setForm(empty)
    setQuery(empty)
    setOffset(0)
  }

  const chainLabel = (c: string) => (c ? c : '—')
  const statusClass = (s: RunRow['status']) =>
    s === 'ok' ? 'text-green-400' : s === 'error' ? 'text-red-400' : 'text-yellow-400'

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-semibold text-sm">{t('adminRuns.title')}</h2>
        <p className="text-xs text-text-muted mt-1">{t('adminRuns.subtitle')}</p>
      </div>

      {/* Filters */}
      <div className="glass-card p-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-text-muted">
          <span className="block mb-1">{t('adminRuns.status')}</span>
          <select
            value={form.status}
            onChange={e => setForm({ ...form, status: e.target.value })}
            className="px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none"
          >
            <option value="">{t('adminRuns.anyStatus')}</option>
            <option value="running">{t('adminRuns.running')}</option>
            <option value="ok">{t('adminRuns.ok')}</option>
            <option value="error">{t('adminRuns.error')}</option>
          </select>
        </label>
        <label className="text-xs text-text-muted">
          <span className="block mb-1">{t('adminRuns.chain')}</span>
          <select
            value={form.chain}
            onChange={e => setForm({ ...form, chain: e.target.value })}
            className="px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none"
          >
            <option value="">{t('adminRuns.anyChain')}</option>
            {CHAINS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="text-xs text-text-muted">
          <span className="block mb-1">{t('adminRuns.agentId')}</span>
          <input
            value={form.agentId}
            onChange={e => setForm({ ...form, agentId: e.target.value })}
            placeholder={t('adminRuns.agentIdPlaceholder')}
            className="w-28 px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none"
          />
        </label>
        <label className="text-xs text-text-muted grow min-w-[12rem]">
          <span className="block mb-1">{t('adminRuns.subject')}</span>
          <input
            value={form.subject}
            onChange={e => setForm({ ...form, subject: e.target.value })}
            placeholder={t('adminRuns.subjectPlaceholder')}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none"
          />
        </label>
        <button onClick={applyFilter} className="btn-primary px-4 py-2 text-sm">{t('adminRuns.filter')}</button>
        <button onClick={resetFilter} className="px-4 py-2 text-sm text-text-muted hover:text-text-secondary">
          {t('adminRuns.reset')}
        </button>
        <button onClick={load} className="p-2 text-text-muted hover:text-text-secondary" title={t('adminRuns.reload')}>
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Table */}
      <div className="glass-card overflow-x-auto">
        {loading ? (
          <div className="p-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-text-muted" /></div>
        ) : failed ? (
          <div className="p-8 text-center text-sm text-red-400">{t('adminRuns.loadFailed')}</div>
        ) : runs.length === 0 ? (
          <div className="p-8 text-center text-sm text-text-muted">{t('adminRuns.empty')}</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-text-muted border-b border-white/5">
              <tr>
                <th className="text-left p-3 font-normal">{t('adminRuns.time')}</th>
                <th className="text-left p-3 font-normal">{t('adminRuns.runId')}</th>
                <th className="text-left p-3 font-normal">{t('adminRuns.agent')}</th>
                <th className="text-left p-3 font-normal">{t('adminRuns.chain')}</th>
                <th className="text-left p-3 font-normal">{t('adminRuns.model')}</th>
                <th className="text-left p-3 font-normal">{t('adminRuns.status')}</th>
                <th className="text-right p-3 font-normal">{t('adminRuns.tokens')}</th>
                <th className="text-right p-3 font-normal">{t('adminRuns.latency')}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {runs.map(run => {
                const open = openId === run.runId
                return (
                  <Fragment key={run.runId}>
                    <tr
                      onClick={() => setOpenId(open ? null : run.runId)}
                      className="border-b border-white/5 hover:bg-white/5 cursor-pointer"
                    >
                      <td className="p-3 whitespace-nowrap text-text-muted">{fmtTime(run.startedAt)}</td>
                      <td className="p-3 font-mono">{short(run.runId)}</td>
                      <td className="p-3">{run.agentId === null ? '—' : run.agentId}</td>
                      <td className="p-3">{chainLabel(run.chain)}</td>
                      <td className="p-3">{run.model || '—'}</td>
                      <td className={`p-3 ${statusClass(run.status)}`}>{t(`adminRuns.${run.status}`)}</td>
                      <td className="p-3 text-right">{run.totalTokens.toLocaleString()}</td>
                      <td className="p-3 text-right text-text-muted">{fmtLatency(run.latencyMs)}</td>
                      <td className="p-2 text-text-muted">
                        <ChevronRight className={`w-4 h-4 transition-transform ${open ? 'rotate-90' : ''}`} />
                      </td>
                    </tr>
                    {open && (
                      <tr className="bg-white/3">
                        <td colSpan={9} className="p-4">
                          <div className="grid sm:grid-cols-3 gap-3 text-xs">
                            <Field label={t('adminRuns.tenant')} value={run.tenantAddress || run.tenantId || '—'} mono />
                            <Field label={t('adminRuns.subject')} value={run.subject || run.endUserId || '—'} mono />
                            <Field label={t('adminRuns.llmSource')} value={run.llmSource || '—'} />
                            <Field label={t('adminRuns.promptTokens')} value={run.promptTokens.toLocaleString()} />
                            <Field label={t('adminRuns.completionTokens')} value={run.completionTokens.toLocaleString()} />
                            <Field label={t('adminRuns.totalTokens')} value={run.totalTokens.toLocaleString()} />
                            <Field label={t('adminRuns.toolCalls')} value={String(run.toolCalls)} />
                            <Field label={t('adminRuns.messageChars')} value={String(run.messageChars)} />
                            <Field label={t('adminRuns.finishedAt')} value={fmtTime(run.finishedAt)} />
                            <Field label={t('adminRuns.idempotencyKey')} value={run.idempotencyKey || '—'} mono />
                          </div>
                          {run.error && (
                            <div className="mt-3 text-xs">
                              <div className="text-text-muted mb-1">{t('adminRuns.errorLabel')}</div>
                              <pre className="p-3 bg-red-500/10 text-red-300 rounded-lg whitespace-pre-wrap break-all">{run.error}</pre>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {!loading && !failed && total > 0 && (
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>
            {t('adminRuns.range', {
              from: offset + 1,
              to: offset + runs.length,
              n: total,
            })}
          </span>
          <div className="flex gap-2">
            <button
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="px-3 py-1.5 rounded-lg bg-white/5 disabled:opacity-40"
            >
              {t('adminRuns.prev')}
            </button>
            <button
              disabled={offset + runs.length >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="px-3 py-1.5 rounded-lg bg-white/5 disabled:opacity-40"
            >
              {t('adminRuns.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-text-muted">{label}</div>
      <div className={`mt-0.5 ${mono ? 'font-mono break-all' : ''}`}>{value}</div>
    </div>
  )
}
