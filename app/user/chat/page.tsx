// app/user/chat/page.tsx — My Chats & My Agents
// 统一入口：我的 Agent（owned + 中心化发布管理）与可对话的订阅 Agent。
// （原 /agent 工作台、/user/agents、/dashboard/agent 已合并/移除，消除重复。）
'use client'

import { AppLayout } from '@/components/layout/AppLayout'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'
import { useAccount } from 'wagmi'
import { useState, useMemo, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import {
  Brain, MessageSquare, Loader2, AlertTriangle, ArrowRight, Plus,
  Globe, Lock, RefreshCw, Edit3, Eye, Trash2, X, Zap, CheckCircle2, Users, ChevronDown,
} from 'lucide-react'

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

export default function MyChatsPage() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const { myAgentIds, isLoading: loadingIds } = useMyAgentIds()
  const { agents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { accessToken, isAuthenticated: isGatewayAuth, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const periodLabel = (p: string): string => {
    const map: Record<string, string> = {
      day: t('userAgents.periodDay'), week: t('userAgents.periodWeek'),
      month: t('userAgents.periodMonth'), year: t('userAgents.periodYear'),
    }
    return map[p] || p
  }

  // 我的 Agent（owned）；订阅的 Agent（可对话，非 owned）
  const myAgents = useMemo(
    () => agents.filter(a => a.owner?.toLowerCase() === address?.toLowerCase()),
    [agents, address]
  )
  const subscribedAgents = useMemo(
    () => agents.filter(a => myAgentIds.has(a.id) && a.owner?.toLowerCase() !== address?.toLowerCase()),
    [agents, myAgentIds, address]
  )

  // ---- 中心化 Agent 管理（原 /user/agents，并入本页可折叠面板） ----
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
  const [manageOpen, setManageOpen] = useState(false)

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
  }, [accessToken, t])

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

  const isLoading = loadingIds || loadingAgents

  if (!isConnected) {
    return (
      <AppLayout>
        <div className="max-w-4xl mx-auto text-center py-20">
          <AlertTriangle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
          <h2 className="heading-md mb-3">{t('userChatPage.connectWallet')}</h2>
          <p className="body text-text-muted">{t('userChatPage.connectHint')}</p>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center">
                <MessageSquare className="w-5 h-5 text-accent-purple" />
              </div>
              {t('userChatPage.title')}
            </h1>
            <p className="body text-text-secondary mt-1">{t('userChatPage.subtitle')}</p>
          </div>
          <Link href="/marketplace" className="btn-primary text-sm py-2 whitespace-nowrap">
            <Brain className="w-4 h-4 shrink-0" /> {t('userChatPage.browseMarketplace')}
          </Link>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-text-muted animate-spin" />
          </div>
        ) : (
          <>
            {/* ── 我的 Agent（owned）── */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-5 h-5 text-accent-purple" />
                <h2 className="text-lg font-semibold">{t('userChatPage.sectionMyAgents')}</h2>
                <span className="text-xs text-text-muted">{t('userChatPage.sectionMyAgentsHint')}</span>
              </div>

              {myAgents.length === 0 ? (
                <div className="text-center py-12 glass-card">
                  <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <h3 className="font-semibold mb-1">{t('userChatPage.emptyOwned')}</h3>
                  <p className="body text-text-muted mb-4">{t('userChatPage.emptyOwnedHint')}</p>
                  <Link href="/studio" className="btn-primary text-sm inline-block whitespace-nowrap flex-nowrap"><Plus className="w-4 h-4 shrink-0" /> {t('userChatPage.createAgent')}</Link>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {myAgents.map(a => (
                    <div key={a.id} className="glass-card p-5 rounded-xl">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-5 h-5 text-accent-purple" />
                        </div>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">
                          {t('userChatPage.owned')}
                        </span>
                      </div>
                      <h3 className="font-semibold truncate mb-1">{a.name || t('userChatPage.agentNumber', { id: a.id })}</h3>
                      <p className="text-xs text-text-muted mb-4 min-h-[2rem] truncate">
                        {a.description ? (a.description.length > 90 ? `${a.description.slice(0, 90)}…` : a.description) : t('userChatPage.noDescription')}
                      </p>
                      <div className="flex items-center gap-2">
                        <Link href={`/user/chat/${a.id}`} className="btn-primary text-xs py-1.5 px-3">
                          <MessageSquare className="w-3.5 h-3.5" /> {t('userChatPage.startChatting')}
                        </Link>
                        <Link href={`/marketplace/agent/${a.id}`} className="btn-secondary text-xs py-1.5 px-3">
                          <Eye className="w-3.5 h-3.5" /> {t('userAgents.view')}
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 中心化 Agent 管理（可折叠） */}
              <div className="mt-4 glass-card">
                <button
                  onClick={() => setManageOpen(!manageOpen)}
                  className="w-full flex items-center justify-between gap-3 p-4 text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Globe className="w-4 h-4 text-accent-cyan" /> {t('userChatPage.manageCentral')}
                    <span className="hidden sm:inline text-xs text-text-muted font-normal">{t('userChatPage.manageCentralHint')}</span>
                  </span>
                  <ChevronDown className={`w-4 h-4 text-text-muted transition-transform ${manageOpen ? 'rotate-180' : ''}`} />
                </button>

                {manageOpen && (
                  <div className="px-4 pb-4 space-y-3">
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

                    {centralError && (
                      <div className="p-3 rounded-lg bg-red-400/5 border border-red-400/10 text-sm text-red-400 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" /> {centralError}
                      </div>
                    )}

                    {loadingCentral ? (
                      <div className="flex items-center justify-center py-8"><Loader2 className="w-6 h-6 text-text-muted animate-spin" /></div>
                    ) : centralAgents.length === 0 ? (
                      <p className="text-sm text-text-muted py-2">{t('userAgents.noCentralAgents')}</p>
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
                )}
              </div>
            </div>

            {/* ── 订阅的 Agent（可对话）── */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <MessageSquare className="w-5 h-5 text-accent-cyan" />
                <h2 className="text-lg font-semibold">{t('userChatPage.sectionSubscribed')}</h2>
              </div>
              {subscribedAgents.length === 0 ? (
                <div className="text-center py-12 glass-card">
                  <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <h3 className="font-semibold mb-1">{t('userChatPage.empty')}</h3>
                  <p className="body text-text-muted mb-4">{t('userChatPage.emptyHint')}</p>
                  <Link href="/marketplace" className="btn-primary text-sm inline-block whitespace-nowrap flex-nowrap"><Brain className="w-4 h-4 shrink-0" /> {t('userChatPage.browseMarketplace')}</Link>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {subscribedAgents.map(a => (
                    <Link key={a.id} href={`/user/chat/${a.id}`} className="glass-card-hover p-5 rounded-xl group">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-5 h-5 text-accent-purple" />
                        </div>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent-purple/10 text-accent-purple">
                          {t('userChatPage.subscribed')}
                        </span>
                      </div>
                      <h3 className="font-semibold truncate mb-1">{a.name || t('userChatPage.agentNumber', { id: a.id })}</h3>
                      <p className="text-xs text-text-muted mb-4 min-h-[2rem] truncate">
                        {a.description ? (a.description.length > 90 ? `${a.description.slice(0, 90)}…` : a.description) : t('userChatPage.noDescription')}
                      </p>
                      <div className="flex items-center gap-1 text-xs text-accent-purple group-hover:gap-2 transition-all">
                        {t('userChatPage.startChatting')} <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  )
}
