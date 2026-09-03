// app/agent/page.tsx — AgentX 桌面端 Agent 面板（C-5）
// ---------------------------------------------------------------------------
// 定位：纯 Agent 管理 + 工具使用。面板聚合 市场 / 我的 Agent / 对话 / 定时任务 /
// 订阅 五大板块；钱包仅作为底层支付基础设施（入口收敛到「Agent 钱包」），
// 不作为独立 Web3 产品呈现。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useSessionHistory } from '@/hooks/user/useSessionHistory'
import { useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL_OPTIONAL as GATEWAY } from '@/lib/gateway'
import {
  ShoppingBag, Brain, MessageSquare, CalendarClock, CreditCard, Wallet,
  ArrowRight, Loader2, AlertCircle, RefreshCw, Hexagon, Plus, KeyRound,
} from 'lucide-react'

type PanelTab = 'market' | 'my' | 'chat' | 'schedules' | 'subscriptions'

interface ScheduleRow {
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

const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleString() : '—'

export default function AgentPanelPage() {
  const { isConnected } = useAccount()
  const { accessToken } = useGatewayAuth(GATEWAY)
  const [tab, setTab] = useState<PanelTab>('market')

  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const { sessions, isLoading: loadingSessions, refetch: refetchSessions } = useSessionHistory(20)
  const { subscriptions, isLoading: loadingSubs } = useUserSubscriptions()

  const [schedules, setSchedules] = useState<ScheduleRow[]>([])
  const [loadingSchedules, setLoadingSchedules] = useState(false)
  const [schedulesError, setSchedulesError] = useState<string | null>(null)

  const loadSchedules = useCallback(async () => {
    if (!accessToken) return
    setLoadingSchedules(true)
    setSchedulesError(null)
    try {
      const res = await fetch(`${GATEWAY}/api/v1/schedules`, { headers: { Authorization: `Bearer ${accessToken}` } })
      const data = await res.json() as { schedules?: ScheduleRow[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'Load failed')
      setSchedules(data.schedules ?? [])
    } catch (err) {
      setSchedulesError(err instanceof Error ? err.message : 'Load failed')
    } finally {
      setLoadingSchedules(false)
    }
  }, [accessToken])

  useEffect(() => { loadSchedules() }, [loadSchedules])

  const myAgents = allAgents.filter(a => myAgentIds.has(a.id))
  const agentName = (id: number | null) => {
    const a = allAgents.find(x => x.id === id)
    return a?.metadata?.name || (id ? `Agent #${id}` : '—')
  }

  const tabs: { key: PanelTab; label: string; icon: typeof ShoppingBag }[] = [
    { key: 'market', label: '市场', icon: ShoppingBag },
    { key: 'my', label: '我的 Agent', icon: Brain },
    { key: 'chat', label: '对话', icon: MessageSquare },
    { key: 'schedules', label: '定时任务', icon: CalendarClock },
    { key: 'subscriptions', label: '订阅', icon: CreditCard },
  ]

  return (
    <div className="min-h-screen flex">
      {/* ── 左栏 ── */}
      <aside className="w-56 border-r border-white/5 bg-bg/80 flex flex-col shrink-0">
        <div className="p-4 border-b border-white/5">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center ring-1 ring-white/10">
              <Hexagon className="w-4 h-4 text-white" strokeWidth={2} />
            </div>
            <div>
              <div className="text-sm font-bold text-text-primary group-hover:text-accent-purple transition-colors">AgentX</div>
              <div className="text-[10px] text-text-muted">Agent 面板</div>
            </div>
          </Link>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {tabs.map(t => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                  active
                    ? 'bg-accent-purple/10 text-accent-purple ring-1 ring-accent-purple/20 font-medium'
                    : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
                }`}
              >
                <t.icon className="w-4 h-4 flex-shrink-0" />
                {t.label}
              </button>
            )
          })}
          <Link
            href="/user/agent-wallets"
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-secondary hover:bg-white/5 hover:text-text-primary transition-all"
          >
            <Wallet className="w-4 h-4 flex-shrink-0" />
            Agent 钱包
          </Link>
        </nav>
        <div className="p-3 border-t border-white/5 space-y-2">
          <div className="flex items-center justify-center"><WalletConnect /></div>
          <Link href="/" className="block text-center text-[11px] text-text-muted hover:text-text-secondary transition-colors">
            打开完整站点 →
          </Link>
        </div>
      </aside>

      {/* ── 主内容 ── */}
      <main className="flex-1 p-6 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          {/* 头部 */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="heading-md">{tabs.find(t => t.key === tab)?.label}</h1>
              <p className="text-sm text-text-secondary mt-0.5">
                {isConnected ? '管理你的 Agent 与工具' : '连接钱包后管理你的 Agent'}
              </p>
            </div>
            {tab === 'my' && (
              <Link href="/studio" className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> 创建 Agent</Link>
            )}
            {tab === 'chat' && (
              <Link href="/user/chat" className="btn-primary text-sm py-2"><MessageSquare className="w-4 h-4" /> 新建对话</Link>
            )}
            {tab === 'schedules' && (
              <Link href="/user/schedules" className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> 新建定时任务</Link>
            )}
          </div>

          {/* ── 市场 ── */}
          {tab === 'market' && (
            <div className="space-y-4">
              {loadingAgents ? (
                <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {allAgents.slice(0, 9).map(a => (
                    <Link key={a.id} href={`/marketplace/agent/${a.id}`} className="glass-card glass-card-hover p-4">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-4.5 h-4.5 text-accent-purple" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm truncate">{a.metadata?.name || `Agent #${a.id}`}</div>
                          <p className="text-xs text-text-muted line-clamp-2 mt-0.5">{a.metadata?.description}</p>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              <div className="flex justify-center">
                <Link href="/marketplace" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                  浏览全部市场 <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {/* ── 我的 Agent ── */}
          {tab === 'my' && (
            <div className="space-y-3">
              {loadingAgents ? (
                <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : myAgents.length === 0 ? (
                <div className="text-center py-16 glass-card">
                  <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <p className="text-text-secondary mb-4">还没有自有 Agent</p>
                  <Link href="/studio" className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> 创建第一个 Agent</Link>
                </div>
              ) : (
                myAgents.map(a => (
                  <div key={a.id} className="glass-card glass-card-hover p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex gap-3 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                          <Brain className="w-5 h-5 text-accent-purple" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{a.metadata?.name || `Agent #${a.id}`}</div>
                          <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{a.metadata?.description}</p>
                        </div>
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <Link href={`/marketplace/agent/${a.id}`} className="btn-secondary text-xs py-1.5 px-3">查看</Link>
                        <Link href={`/user/chat/${a.id}`} className="btn-primary text-xs py-1.5 px-3"><MessageSquare className="w-3.5 h-3.5" /> 对话</Link>
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div className="flex justify-center gap-3 pt-2">
                <Link href="/user/agent-wallets" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" /> 配置 Agent 支付钱包
                </Link>
              </div>
            </div>
          )}

          {/* ── 对话 ── */}
          {tab === 'chat' && (
            <div className="space-y-3">
              {loadingSessions ? (
                <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : sessions.length === 0 ? (
                <div className="text-center py-16 glass-card">
                  <MessageSquare className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <p className="text-text-secondary mb-4">还没有对话记录</p>
                  <Link href="/user/chat" className="btn-primary text-sm inline-block"><MessageSquare className="w-4 h-4" /> 开始新对话</Link>
                </div>
              ) : (
                sessions.slice(0, 10).map(s => (
                  <Link key={String(s.session_id)} href={`/user/chat/${s.agent_id}`} className="glass-card glass-card-hover p-4 block">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center flex-shrink-0">
                          <MessageSquare className="w-4 h-4 text-accent-cyan" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{agentName(s.agent_id)}</div>
                          <div className="text-xs text-text-muted mt-0.5">会话 #{String(s.session_id)} · {Number(s.event_count)} 事件</div>
                        </div>
                      </div>
                      <span className="text-xs text-text-muted shrink-0">{fmtDate(s.last_event_at)}</span>
                    </div>
                  </Link>
                ))
              )}
              {!loadingSessions && sessions.length > 0 && (
                <div className="flex justify-center">
                  <Link href="/user/chat/history" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                    全部会话 <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* ── 定时任务 ── */}
          {tab === 'schedules' && (
            <div className="space-y-3">
              {loadingSchedules ? (
                <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : schedulesError ? (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">{schedulesError}</div>
              ) : schedules.length === 0 ? (
                <div className="text-center py-16 glass-card">
                  <CalendarClock className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <p className="text-text-secondary mb-4">还没有定时任务</p>
                  <Link href="/user/schedules" className="btn-primary text-sm inline-block"><Plus className="w-4 h-4" /> 新建定时任务</Link>
                </div>
              ) : (
                schedules.map(s => (
                  <div key={s.id} className="glass-card glass-card-hover p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-yellow-400/10 flex items-center justify-center flex-shrink-0">
                          <CalendarClock className="w-4 h-4 text-yellow-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{s.title || `定时任务 #${s.id}`}</div>
                          <div className="text-xs text-text-muted line-clamp-1 mt-0.5">
                            Agent: {agentName(s.agent_id)} · {s.schedule_type === 'interval' ? `每 ${Math.round((s.interval_seconds || 0) / 3600)} 小时` : `一次 ${fmtDate(s.run_at)}`}
                          </div>
                        </div>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${s.enabled ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                        {s.enabled ? '已启用' : '已停用'}
                      </span>
                    </div>
                  </div>
                ))
              )}
              {!loadingSchedules && !schedulesError && schedules.length > 0 && (
                <div className="flex justify-center">
                  <Link href="/user/schedules" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                    管理定时任务 <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* ── 订阅 ── */}
          {tab === 'subscriptions' && (
            <div className="space-y-3">
              {loadingSubs ? (
                <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : (subscriptions?.length ?? 0) === 0 ? (
                <div className="text-center py-16 glass-card">
                  <CreditCard className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                  <p className="text-text-secondary mb-4">还没有订阅</p>
                  <Link href="/marketplace" className="btn-primary text-sm inline-block">浏览 Agent 并订阅</Link>
                </div>
              ) : (
                subscriptions!.map(sub => (
                  <div key={sub.subscriptionId.toString()} className="glass-card glass-card-hover p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-green-400/10 flex items-center justify-center flex-shrink-0">
                          <CreditCard className="w-4 h-4 text-green-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{agentName(Number(sub.agentId))}</div>
                          <div className="text-xs text-text-muted mt-0.5">
                            {Number(sub.totalPaid) > 0 ? `已付 ${(Number(sub.totalPaid) / 1e18).toFixed(4)} OXA` : '订阅'} · 到期 {new Date(Number(sub.endDate) * 1000).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${sub.isActive ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                          {sub.isActive ? '有效' : '已过期'}
                        </span>
                        <Link href={`/user/chat/${Number(sub.agentId)}`} className="btn-primary text-xs py-1.5 px-3"><MessageSquare className="w-3.5 h-3.5" /> 对话</Link>
                      </div>
                    </div>
                  </div>
                ))
              )}
              {!loadingSubs && (subscriptions?.length ?? 0) > 0 && (
                <div className="flex justify-center">
                  <Link href="/user/subscriptions" className="btn-secondary text-sm py-2 inline-flex items-center gap-1.5">
                    管理订阅 <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
