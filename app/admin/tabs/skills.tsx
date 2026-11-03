// B-end Skills Review Tab — 技能市场上架审核（PUT /api/v1/skills/:id/review）
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, RefreshCw, Tag, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { GATEWAY } from './shared'

interface PendingSkill {
  id: number
  name: string
  description: string
  category: string
  publisher?: string
  inputSchema?: Record<string, unknown>
  createdAt?: string
}

export default function SkillsTab({ headers }: { headers: Record<string, string> }) {
  const { t } = useTranslation()
  const [skills, setSkills] = useState<PendingSkill[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)
  const [note, setNote] = useState<Record<number, string>>({})

  const fetchSkills = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const r = await fetch(`${GATEWAY}/api/v1/skills/pending?limit=100`, { headers })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
      setSkills(d.skills || [])
    } catch (e) {
      // 静默失败会让 401/500 显示成「暂无待审核」，这里显式暴露。
      setError((e as Error).message)
    }
    finally { setLoading(false) }
  }, [headers])

  useEffect(() => { fetchSkills() }, [fetchSkills])

  const decide = async (id: number, action: 'approve' | 'reject') => {
    setBusy(id)
    try {
      const r = await fetch(`${GATEWAY}/api/v1/skills/${id}/review`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ action, note: note[id] || undefined }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || t('adminSkills.decisionFailed'))
      setSkills(prev => prev.filter(s => s.id !== id))
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm">{t('adminSkills.title')}</h3>
        <button onClick={fetchSkills} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5">
          <RefreshCw className="w-3 h-3" /> {t('adminSkills.refresh')}
        </button>
      </div>

      {error && (
        <div className="glass-card p-3 text-xs text-red-400 border border-red-400/20">{error}</div>
      )}

      {loading ? (
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-text-muted" />
      ) : skills.length === 0 ? (
        <div className="glass-card p-8 text-center text-sm text-text-muted">{t('adminSkills.empty')}</div>
      ) : (
        skills.map(skill => (
          <div key={skill.id} className="glass-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{skill.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-accent-purple/15 text-accent-purple">
                    {skill.category}
                  </span>
                  <span className="text-[10px] text-text-muted font-mono">#{skill.id}</span>
                </div>
                <p className="text-xs text-text-secondary mt-1">{skill.description}</p>
                <div className="flex flex-wrap gap-3 mt-1.5 text-[11px] text-text-muted">
                  {skill.publisher && (
                    <span className="font-mono">{skill.publisher.slice(0, 10)}…</span>
                  )}
                  {skill.inputSchema && (
                    <span className="flex items-center gap-1">
                      <Tag className="w-3 h-3" />
                      {t('adminSkills.params', { count: Object.keys(skill.inputSchema.properties ?? {}).length })}
                    </span>
                  )}
                  {skill.createdAt && (
                    <span>{t('adminSkills.submittedAt', { date: new Date(skill.createdAt).toLocaleString() })}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  placeholder={t('adminSkills.note')}
                  value={note[skill.id] || ''}
                  onChange={e => setNote({ ...note, [skill.id]: e.target.value })}
                  className="w-40 px-2 py-1.5 bg-white/5 border border-white/5 rounded-lg text-xs focus:outline-none focus:border-accent-purple/40"
                />
                <button onClick={() => decide(skill.id, 'approve')} disabled={busy === skill.id}
                  className="btn-primary text-xs px-3 py-1.5 disabled:opacity-30">
                  {busy === skill.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />} {t('adminSkills.approve')}
                </button>
                <button onClick={() => decide(skill.id, 'reject')} disabled={busy === skill.id}
                  className="btn-secondary text-xs px-3 py-1.5 text-red-400 disabled:opacity-30">
                  <X className="w-3 h-3" /> {t('adminSkills.reject')}
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  )
}
