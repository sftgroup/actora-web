// app/user/agent-wallets/page.tsx — Agent MPC 支付钱包管理（C-4）
// ---------------------------------------------------------------------------
// 定位：纯 Agent 管理 —— 申请 MPC 钱包 → 绑定多个自有 agent → 解锁付款会话
// → agent 委派时自动代付。页面不展示余额/转账/智能账户等传统 Web3 功能，
// 钱包仅作为底层支付基础设施。
// ---------------------------------------------------------------------------
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { AppLayout } from '@/components/layout/AppLayout'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { usePartnerGatewayAuth } from '@/hooks/usePartnerGatewayAuth'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useAgentWallets } from '@/hooks/user/useAgentWallets'
import { sendMpcCode, registerOrRecoverMpcWallet } from '@/lib/pocketx/mpc'
import {
  Brain, Wallet, KeyRound, Mail, X, Loader2, CheckCircle, ShieldCheck,
  ShieldAlert, AlertCircle, RefreshCw, Unplug, Link2, Lock, Unlock,
} from 'lucide-react'

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`
const MPC_APP_KEY = 'agentx-mpc-pay-app'

function loadAppliedWallet(): { email: string; address: string } | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(MPC_APP_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { email?: string; address?: string }
    return parsed.email && parsed.address ? { email: parsed.email, address: parsed.address } : null
  } catch {
    return null
  }
}

function saveAppliedWallet(email: string, address: string): void {
  try {
    window.localStorage.setItem(MPC_APP_KEY, JSON.stringify({ email, address }))
  } catch {
    /* storage may be unavailable */
  }
}

/** 申请 MPC 钱包弹窗（邮箱 + 验证码，复用 MPC 服务 register/recover） */
function ApplyWalletModal({ onClose, onApplied }: { onClose: () => void; onApplied: (email: string, address: string) => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSendCode = async () => {
    if (!email.trim()) return
    setSending(true)
    setError(null)
    try {
      await sendMpcCode(email.trim())
      setCodeSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send code')
    } finally {
      setSending(false)
    }
  }

  const handleApply = async () => {
    if (!email.trim() || !code.trim()) return
    setSending(true)
    setError(null)
    try {
      const { address } = await registerOrRecoverMpcWallet(email.trim(), code.trim())
      saveAppliedWallet(email.trim(), address)
      onApplied(email.trim(), address)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apply failed')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-sm glass-card p-6 rounded-2xl">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-accent-purple/10 flex items-center justify-center">
            <Wallet className="w-4 h-4 text-accent-purple" />
          </div>
          <h3 className="font-semibold">申请 Agent 支付钱包</h3>
        </div>
        <p className="text-xs text-text-muted mb-4">
          用邮箱申请一个 MPC 支付钱包，绑定到你的自有 Agent 后，Agent 在委派任务时可自动代付。邮箱验证码仅用于解锁付款会话，不接触私钥。
        </p>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">邮箱</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
            />
          </div>
          <button
            onClick={handleSendCode}
            disabled={sending || !email.trim()}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {codeSent ? '重新发送验证码' : '发送验证码'}
          </button>
          {codeSent && (
            <div>
              <label className="text-xs text-text-muted mb-1 block">验证码</label>
              <input
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="6-digit"
                inputMode="numeric"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
              />
            </div>
          )}
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{error}</div>
          )}
          {codeSent && (
            <button
              onClick={handleApply}
              disabled={sending || !code.trim()}
              className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
            >
              {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              确认申请
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** 解锁付款会话弹窗（邮箱验证码） */
function UnlockModal({ agentName, onClose, onUnlock }: { agentName: string; onClose: () => void; onUnlock: (code: string) => Promise<void> }) {
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleUnlock = async () => {
    if (!code.trim()) return
    setSending(true)
    setError(null)
    try {
      await onUnlock(code.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlock failed')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-sm glass-card p-6 rounded-2xl">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-accent-cyan/10 flex items-center justify-center">
            <KeyRound className="w-4 h-4 text-accent-cyan" />
          </div>
          <h3 className="font-semibold">解锁付款会话</h3>
        </div>
        <p className="text-xs text-text-muted mb-4">
          {agentName} 的支付钱包需要邮箱验证码解锁付款会话（有效期 7 天）。解锁后 Agent 可在委派时自动代付。
        </p>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">验证码</label>
            <input
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="6-digit"
              inputMode="numeric"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-cyan/50"
            />
          </div>
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{error}</div>
          )}
          <button
            onClick={handleUnlock}
            disabled={sending || !code.trim()}
            className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            解锁
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AgentWalletsPage() {
  const { isConnected } = useAccount()
  const { context } = usePartnerGatewayAuth({ intent: 'user' })
  const accessToken = context?.accessToken ?? null
  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const { wallets, loading: loadingWallets, bind, unlock, unbind, reload } = useAgentWallets(accessToken)

  const [applyOpen, setApplyOpen] = useState(false)
  const [unlockTarget, setUnlockTarget] = useState<number | null>(null)
  const [applied, setApplied] = useState<{ email: string; address: string } | null>(() => loadAppliedWallet())
  const [busy, setBusy] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const myAgents = allAgents.filter(a => myAgentIds.has(a.id))
  const walletByAgent = new Map(wallets.map(w => [w.agent_id, w]))

  const handleBind = async (agentId: number) => {
    if (!applied) return
    setBusy(agentId)
    setActionError(null)
    try {
      await bind(agentId, applied.email, applied.address)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Bind failed')
    } finally {
      setBusy(null)
    }
  }

  const handleUnbind = async (agentId: number) => {
    if (!window.confirm('确定解绑该 Agent 的支付钱包？解绑后 Agent 不再自动代付。')) return
    setBusy(agentId)
    setActionError(null)
    try {
      await unbind(agentId)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unbind failed')
    } finally {
      setBusy(null)
    }
  }

  const handleUnlock = async (code: string) => {
    if (unlockTarget === null) return
    setActionError(null)
    await unlock(unlockTarget, code)
  }

  if (!isConnected) {
    return (
      <AppLayout>
        <div className="max-w-4xl mx-auto text-center py-20">
          <AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
          <h2 className="heading-md mb-3">Connect Your Wallet</h2>
          <p className="body text-text-muted">连接钱包以管理你的 Agent 支付钱包。</p>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-accent-purple" />
              </div>
              Agent 支付钱包
            </h1>
            <p className="body text-text-secondary mt-1">
              为你的自有 Agent 配置 MPC 支付钱包，委派任务时自动代付。钱包仅作底层支付，不做资产管理。
            </p>
          </div>
          <div className="flex items-center gap-3">
            <WalletConnect />
            <Link href="/user/agents" className="btn-secondary text-sm py-2"><Brain className="w-4 h-4" /> 我的 Agent</Link>
          </div>
        </div>

        {/* MPC 支付钱包申请状态 */}
        <div className="glass-card p-5">
          {applied ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-green-400/10 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-green-400" />
                </div>
                <div>
                  <div className="font-semibold flex items-center gap-2">
                    已申请 MPC 支付钱包
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-400/10 text-green-400">可用</span>
                  </div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {applied.email} · {short(applied.address)}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setApplyOpen(true)} className="btn-secondary text-xs py-2 px-3">
                  <RefreshCw className="w-3.5 h-3.5" /> 切换邮箱
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-yellow-400/10 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5 text-yellow-400" />
                </div>
                <div>
                  <div className="font-semibold">尚未申请支付钱包</div>
                  <div className="text-xs text-text-muted mt-0.5">
                    申请一个 MPC 支付钱包，绑定到自有 Agent 后即可自动代付任务费用。
                  </div>
                </div>
              </div>
              <button onClick={() => setApplyOpen(true)} className="btn-primary text-xs py-2 px-4">
                <Wallet className="w-3.5 h-3.5" /> 申请 MPC 支付钱包
              </button>
            </div>
          )}
        </div>

        {actionError && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {actionError}
          </div>
        )}

        {/* 自有 Agent 绑定列表 */}
        <div className="glass-card">
          <div className="p-5 border-b border-white/5 flex justify-between items-center">
            <h2 className="font-semibold flex items-center gap-2"><Link2 className="w-4.5 h-4.5 text-accent-purple" /> 绑定到自有 Agent</h2>
            <button onClick={() => reload()} disabled={loadingWallets} className="text-text-muted hover:text-text-secondary">
              <RefreshCw className={`w-4 h-4 ${loadingWallets ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="p-5">
            {loadingAgents || loadingWallets ? (
              <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
            ) : myAgents.length === 0 ? (
              <div className="text-center py-12">
                <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                <p className="text-text-secondary">你还没有自有 Agent。创建或购买 Agent 后即可配置支付钱包。</p>
                <Link href="/marketplace" className="inline-block mt-4 btn-primary text-sm">浏览 Agent</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {myAgents.map(agent => {
                  const w = walletByAgent.get(agent.id)
                  const bound = Boolean(w)
                  const unlocked = w?.session_unlocked ?? false
                  const isBusy = busy === agent.id
                  return (
                    <div key={agent.id} className="glass-card-hover p-4 rounded-xl border border-white/5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                            <Brain className="w-5 h-5 text-accent-purple" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate">{agent.metadata?.name || `Agent #${agent.id}`}</div>
                            <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{agent.metadata?.description}</p>
                            <div className="flex flex-wrap gap-2 mt-2 text-xs">
                              {bound ? (
                                <span className={`px-2 py-0.5 rounded-full ${unlocked ? 'bg-green-400/10 text-green-400' : 'bg-yellow-400/10 text-yellow-400'}`}>
                                  {unlocked ? (
                                    <span className="flex items-center gap-1"><Unlock className="w-3 h-3" /> 已解锁（自动代付）</span>
                                  ) : (
                                    <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> 已绑定 · 会话未解锁</span>
                                  )}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">未绑定</span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">ID #{agent.id}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          {!bound ? (
                            <button
                              onClick={() => handleBind(agent.id)}
                              disabled={!applied || isBusy}
                              className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                              title={!applied ? '请先申请 MPC 支付钱包' : '绑定支付钱包'}
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                              {applied ? '绑定' : '先申请钱包'}
                            </button>
                          ) : (
                            <>
                              {!unlocked && (
                                <button
                                  onClick={() => setUnlockTarget(agent.id)}
                                  disabled={isBusy}
                                  className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                                >
                                  {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                                  解锁付款
                                </button>
                              )}
                              <button
                                onClick={() => handleUnbind(agent.id)}
                                disabled={isBusy}
                                className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                              >
                                <Unplug className="w-3.5 h-3.5" /> 解绑
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {w && (
                        <div className="mt-3 text-[11px] text-text-muted flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {w.email}
                          {w.session_expires_at && (
                            <span className="ml-2">会话至 {new Date(w.session_expires_at).toLocaleString()}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {applyOpen && (
        <ApplyWalletModal
          onClose={() => setApplyOpen(false)}
          onApplied={(email, address) => setApplied({ email, address })}
        />
      )}
      {unlockTarget !== null && (() => {
        const agent = myAgents.find(a => a.id === unlockTarget)
        return (
          <UnlockModal
            agentName={agent?.metadata?.name || `Agent #${unlockTarget}`}
            onClose={() => setUnlockTarget(null)}
            onUnlock={handleUnlock}
          />
        )
      })()}
    </AppLayout>
  )
}
