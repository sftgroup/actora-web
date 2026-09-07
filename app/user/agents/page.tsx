// app/user/agents/page.tsx — My Agents Management
// 链上 Agent 展示 + 中心化 Agent（负 ID）管理（编辑/下架/订阅计划）
'use client'

import { useTranslation } from 'react-i18next'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount } from 'wagmi'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'
import { useState, useMemo, useEffect, useCallback } from 'react'
import {
  Brain, Plus, RefreshCw, ExternalLink, Edit3, Eye, Users,
  Loader2, AlertCircle, Activity, Trash2, CheckCircle2, X, Zap,
  Lock, Globe
} from 'lucide-react'
import Link from 'next/link'

interface CentralAgent {
  id: number
  name: string
  description: string
  tags: string[]
  category: string
  is_active: boolean
  source: 'central'
  created_at: string
  subscriptionPlans: Array<{ planId: number; price: string; period: string; isActive: boolean }>
}

interface CentralPlan {
  planId: number
  price: string
  period: string
  isActive: boolean
}

const PERIODS = ['day', 'week', 'month', 'year'] as const

export default function MyAgentsPage() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()

  const periodLabel = (p: string): string => {
    const map: Record<string, string> = {
      day: t('userAgents.periodDay'), week: t('userAgents.periodWeek'),
      month: t('userAgents.periodMonth'), year: t('userAgents.periodYear'),
    }
    return map[p] || p
  }
  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const { accessToken, isAuthenticated: isGatewayAuth, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  // 中心化 Agent 管理状态
  const [centralAgents, setCentralAgents] = useState<CentralAgent[]>([])
  const [loadingCentral, setLoadingCentral] = useState(false)
  const [centralError, setCentralError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [planFormId, setPlanFormId] = useState<number | null>(null)
  const [planPrice, setPlanPrice] = useState('')
  const [planPeriod, setPlanPeriod] = useState<string>('month')

  const myAgents = useMemo(() =>
    allAgents.filter(a => myAgentIds.has(a.id)),
    [allAgents, myAgentIds]
  )

  const loadCentral = useCallback(async () => {
    if (!accessToken) return
    setLoadingCentral(true)
    setCentralError(null)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/central/mine`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) throw new Error(t('userAgents.gatewayError', { status: res.status }))
      const data = await res.json()
      setCentralAgents((data.agents || []).map((a: any) => ({
        id: Number(a.id),
        name: a.name,
        description: a.description || '',
        tags: a.tags || [],
        category: a.category || 'other',
        is_active: !!a.is_active,
        source: 'central',
        created_at: a.created_at,
        subscriptionPlans: (a.subscriptionPlans || []).map((p: any) => ({
          planId: Number(p.planId),
          price: String(p.price),
          period: p.period,
          isActive: !!p.isActive,
        })),
      })))
    } catch (e: any) {
      setCentralError(e.message || t('userAgents.loadFailed'))
    } finally {
      setLoadingCentral(false)
    }
  }, [accessToken])

  useEffect(() => {
    if (isGatewayAuth && accessToken) loadCentral()
  }, [isGatewayAuth, accessToken, loadCentral])

  const gate = async (): Promise<string | null> => {
    if (!isConnected) { setCentralError(t('userAgents.connectWalletFirst')); return null }
    if (!isGatewayAuth || !accessToken) {
      try { await authenticate() } catch { setCentralError(t('userAgents.gatewayAuthFailed')); return null }
      if (!accessToken) { setCentralError(t('userAgents.signToAuth')); return null }
      return accessToken
    }
    return accessToken
  }

  /** 编辑：PATCH /api/v1/agents/central/:id */
  const saveEdit = async (agent: CentralAgent) => {
    const token = await gate(); if (!token) return
    setBusyId(agent.id)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/central/${agent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: editName.trim(), description: editDesc.trim() }),
      })
      if (!res.ok) { const b = await res.json().catch(() => null); throw new Error(b?.error || t('userAgents.httpError', { status: res.status })) }
      setEditingId(null)
      await loadCentral()
    } catch (e: any) {
      setCentralError(e.message || t('userAgents.saveFailed'))
    } finally {
      setBusyId(null)
    }
  }

  /** 下架：DELETE /:id（软删除）；重新上架：PATCH isActive=true */
  const toggleActive = async (agent: CentralAgent) => {
    const token = await gate(); if (!token) return
    setBusyId(agent.id)
    try {
      const res = agent.is_active
        ? await fetch(`${GATEWAY_URL}/api/v1/agents/central/${agent.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
        : await fetch(`${GATEWAY_URL}/api/v1/agents/central/${agent.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ isActive: true }),
          })
      if (!res.ok) { const b = await res.json().catch(() => null); throw new Error(b?.error || t('userAgents.httpError', { status: res.status })) }
      await loadCentral()
    } catch (e: any) {
      setCentralError(e.message || t('userAgents.operationFailed'))
    } finally {
      setBusyId(null)
    }
  }

  /** 添加订阅计划：POST /:id/plans（x402 周期复付） */
  const addPlan = async (agentId: number) => {
    const token = await gate(); if (!token) return
    const priceOxa = Number(planPrice)
    if (!Number.isFinite(priceOxa) || priceOxa <= 0) { setCentralError(t('userAgents.invalidPrice')); return }
    setBusyId(agentId)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/central/${agentId}/plans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          priceWei: BigInt(Math.floor(priceOxa * 1e18)).toString(),
          period: planPeriod,
        }),
      })
      if (!res.ok) { const b = await res.json().catch(() => null); throw new Error(b?.error || t('userAgents.httpError', { status: res.status })) }
      setPlanFormId(null); setPlanPrice('')
      await loadCentral()
    } catch (e: any) {
      setCentralError(e.message || t('userAgents.planAddFailed'))
    } finally {
      setBusyId(null)
    }
  }

  /** 停用订阅计划：DELETE /:id/plans/:planId */
  const stopPlan = async (agentId: number, planId: number) => {
    const token = await gate(); if (!token) return
    setBusyId(agentId)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/agents/central/${agentId}/plans/${planId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) { const b = await res.json().catch(() => null); throw new Error(b?.error || t('userAgents.httpError', { status: res.status })) }
      await loadCentral()
    } catch (e: any) {
      setCentralError(e.message || t('userAgents.planStopFailed'))
    } finally {
      setBusyId(null)
    }
  }

  if (!isConnected) {
    return (
      <AppLayout><div className="max-w-4xl mx-auto text-center py-20">
        <AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
        <h2 className="heading-md mb-3">{t('userAgents.connectTitle')}</h2>
        <p className="body text-text-muted">{t('userAgents.connectDesc')}</p>
      </div></AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center"><Brain className="w-5 h-5 text-accent-purple" /></div>
              {t('userAgents.title')}
            </h1>
            <p className="body text-text-secondary mt-1">{t('userAgents.subtitle')}</p>
          </div>
          <Link href="/studio" className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> {t('userAgents.createAgent')}</Link>
        </div>

        {/* 中心化 Agent 管理（编辑/下架/订阅计划） */}
        <div className="glass-card p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Globe className="w-5 h-5 text-accent-cyan" /> {t('userAgents.centralAgents')}
            </h2>
            <div className="flex gap-2">
              {!isGatewayAuth && !authLoading && (
                <button onClick={() => authenticate()} className="btn-secondary text-xs py-1.5 px-3">
                  <Lock className="w-3.5 h-3.5" /> {t('userAgents.signToManage')}
                </button>
              )}
              <button onClick={loadCentral} disabled={loadingCentral || !accessToken} className="btn-secondary text-xs py-1.5 px-3">
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCentral ? 'animate-spin' : ''}`} /> {t('userAgents.refresh')}
              </button>
            </div>
          </div>

          {centralError && (
            <div className="p-3 rounded-lg bg-red-400/5 border border-red-400/10 text-sm text-red-400 mb-4 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" /> {centralError}
            </div>
          )}

          {loadingCentral ? (
            <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-text-muted animate-spin" /></div>
          ) : centralAgents.length === 0 ? (
            <p className="text-sm text-text-muted py-4">{t('userAgents.noCentralAgents')}</p>
          ) : (
            <div className="space-y-3">
              {centralAgents.map(agent => {
                const editing = editingId === agent.id
                const busy = busyId === agent.id
                return (
                  <div key={agent.id} className={`p-4 rounded-xl bg-white/3 border ${agent.is_active ? 'border-white/8' : 'border-red-400/20 opacity-70'}`}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex gap-3 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-5 h-5 text-accent-cyan" />
                        </div>
                        <div className="flex-1 min-w-0">
                          {editing ? (
                            <div className="space-y-2">
                              <input value={editName} onChange={e => setEditName(e.target.value)}
                                className="w-full px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40" placeholder={t('userAgents.namePlaceholder')} />
                              <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={2}
                                className="w-full px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40 resize-none" placeholder={t('userAgents.descPlaceholder')} />
                              <div className="flex gap-2">
                                <button onClick={() => saveEdit(agent)} disabled={busy} className="btn-primary text-xs py-1 px-3 disabled:opacity-40">{t('userAgents.save')}</button>
                                <button onClick={() => setEditingId(null)} className="btn-secondary text-xs py-1 px-3">{t('userAgents.cancel')}</button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold truncate">{agent.name || t('userAgents.agentNumber', { id: agent.id })}</h3>
                                <span className={`text-xs px-2 py-0.5 rounded-full ${agent.is_active ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'}`}>
                                  {agent.is_active ? t('userAgents.listed') : t('userAgents.unlisted')}
                                </span>
                              </div>
                              <p className="text-sm text-text-muted line-clamp-1 mt-0.5">{agent.description}</p>
                            </>
                          )}
                        </div>
                      </div>
                      {!editing && (
                        <div className="flex gap-2 flex-shrink-0">
                          <Link href={`/marketplace/agent/${agent.id}`} className="btn-secondary text-xs py-1.5 px-3"><Eye className="w-3.5 h-3.5" /> {t('userAgents.view')}</Link>
                          <button
                            onClick={() => { setEditingId(agent.id); setEditName(agent.name); setEditDesc(agent.description) }}
                            className="btn-secondary text-xs py-1.5 px-3"><Edit3 className="w-3.5 h-3.5" /> {t('userAgents.edit')}</button>
                          <button
                            onClick={() => toggleActive(agent)} disabled={busy}
                            className={`btn-secondary text-xs py-1.5 px-3 disabled:opacity-40 ${agent.is_active ? 'text-red-400' : 'text-green-400'}`}>
                            <Trash2 className="w-3.5 h-3.5" /> {agent.is_active ? t('userAgents.delist') : t('userAgents.relist')}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 订阅计划 */}
                    <div className="mt-3 space-y-2">
                      {agent.subscriptionPlans.map((p: CentralPlan) => (
                        <div key={p.planId} className="flex items-center justify-between gap-3 p-2 rounded-lg bg-white/3">
                          <span className="text-xs text-text-secondary">
                            {t('userAgents.planLine', { price: (Number(p.price) / 1e18).toFixed(2), period: periodLabel(p.period) })}
                          </span>
                          <button onClick={() => stopPlan(agent.id, p.planId)} disabled={busy}
                            className="text-xs text-red-400 hover:text-red-300 transition-colors disabled:opacity-40">
                            <X className="w-3.5 h-3.5 inline mr-1" />{t('userAgents.stop')}
                          </button>
                        </div>
                      ))}
                      {planFormId === agent.id ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <input value={planPrice} onChange={e => setPlanPrice(e.target.value)} type="number" min="0.01" step="0.01"
                            className="w-28 px-2.5 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40" placeholder={t('userAgents.pricePlaceholder')} />
                          <select value={planPeriod} onChange={e => setPlanPeriod(e.target.value)}
                            className="px-2.5 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm text-text-secondary focus:outline-none focus:border-accent-cyan/40">
                            {PERIODS.map(p => <option key={p} value={p}>{periodLabel(p)}</option>)}
                          </select>
                          <button onClick={() => addPlan(agent.id)} disabled={busy} className="btn-primary text-xs py-1.5 px-3 disabled:opacity-40"><CheckCircle2 className="w-3.5 h-3.5" /> {t('userAgents.add')}</button>
                          <button onClick={() => setPlanFormId(null)} className="btn-secondary text-xs py-1.5 px-3">{t('userAgents.cancel')}</button>
                        </div>
                      ) : (
                        <button onClick={() => setPlanFormId(agent.id)} className="text-xs text-accent-cyan hover:underline flex items-center gap-1">
                          <Zap className="w-3.5 h-3.5" /> {t('userAgents.addPlan')}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* 链上我的 Agent */}
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
            <Users className="w-5 h-5 text-accent-purple" /> {t('userAgents.chainAgents')}
          </h2>
          {loadingAgents ? (
            <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
          ) : myAgents.length === 0 ? (
            <div className="text-center py-12 glass-card">
              <div className="w-14 h-14 rounded-2xl bg-accent-purple/10 flex items-center justify-center mx-auto mb-3">
                <Brain className="w-7 h-7 text-accent-purple/40" />
              </div>
              <h3 className="font-semibold mb-1">{t('userAgents.noChainAgents')}</h3>
              <p className="body text-text-muted mb-3 max-w-md mx-auto">
                {t('userAgents.noChainAgentsDesc')}
              </p>
              <Link href="/studio" className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> {t('userAgents.createFirstAgent')}</Link>
            </div>
          ) : (
            <div className="space-y-3">
              {myAgents.map(agent => (
                <div key={agent.id} className="glass-card glass-card-hover p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex gap-4 flex-1 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-accent-purple/20 to-accent-cyan/10 border border-white/10 flex items-center justify-center flex-shrink-0">
                        <Brain className="w-6 h-6 text-accent-purple" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold truncate">{agent.metadata?.name || t('userAgents.agentNumber', { id: agent.id })}</h3>
                        <p className="text-sm text-text-muted line-clamp-1 mt-0.5">{agent.metadata?.description}</p>
                        <div className="flex flex-wrap gap-3 text-xs text-text-muted mt-2">
                          <span className="flex items-center gap-1"><Activity className="w-3 h-3" /> ID #{agent.id}</span>
                          {agent.metadata?.pricing && (
                            <span className="flex items-center gap-1">
                              <span className="text-accent-cyan">{agent.metadata.pricing.amount} {agent.metadata.pricing.currency}</span>
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-white/5 text-text-muted">
                            {agent.metadata?.pricing?.type || 'subscription'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                      <Link href={`/marketplace/agent/${agent.id}`} className="btn-secondary text-xs py-1.5 px-3"><Eye className="w-3.5 h-3.5" /> {t('userAgents.view')}</Link>
                      <Link href={`/user/chat/${agent.id}`} className="btn-primary text-xs py-1.5 px-3"><Edit3 className="w-3.5 h-3.5" /> {t('userAgents.chat')}</Link>
                    </div>
                  </div>
                  {(agent.metadata?.tags) && (
                    <div className="flex gap-1 mt-3">
                      {(agent.metadata.tags as string[]).slice(0, 5).map((t: string) => (
                        <span key={t} className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-text-muted">{t}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  )
}
