// app/user/agent-wallets/page.tsx — Agent MPC 支付钱包管理（C-4）
// ---------------------------------------------------------------------------
// 定位：纯 Agent 管理 —— 申请 MPC 钱包 → 绑定多个自有 agent（绑定即解锁）→
// 查看代付流水 / Session Key 免确认授权 → agent 委派时自动代付。页面不展示
// 余额/转账/智能账户等传统 Web3 功能，钱包仅作为底层支付基础设施。
// ---------------------------------------------------------------------------
'use client'

import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { AppLayout } from '@/components/layout/AppLayout'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { usePartnerGatewayAuth } from '@/hooks/usePartnerGatewayAuth'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useAgentWallets } from '@/hooks/user/useAgentWallets'
import { formatOxa } from '@/lib/format'
import ApplyWalletModal from '@/components/agent-wallets/ApplyWalletModal'
import UnlockModal from '@/components/agent-wallets/UnlockModal'
import { AgentWalletSessionKeyCard } from '@/components/agent-wallets/AgentWalletSessionKeyCard'
import {
  Brain, Wallet, KeyRound, Mail, Loader2, ShieldCheck,
  ShieldAlert, AlertCircle, RefreshCw, Unplug, Link2, Lock, Unlock,
  Receipt,
} from 'lucide-react'

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`
const MPC_APP_KEY = 'actora-mpc-pay-app'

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

export default function AgentWalletsPage() {
  const { t } = useTranslation()
  const { isConnected, address: userAddress } = useAccount()
  const { context } = usePartnerGatewayAuth({ intent: 'user' })
  const accessToken = context?.accessToken ?? null
  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const {
    wallets, loading: loadingWallets, bind, unlock, unbind, reload,
    payments, paymentsLoading,
  } = useAgentWallets(accessToken)

  const [applyOpen, setApplyOpen] = useState(false)
  const [unlockTarget, setUnlockTarget] = useState<number | null>(null)
  const [applied, setApplied] = useState<{ email: string; address: string } | null>(() => loadAppliedWallet())
  // 申请时的邮箱验证码（仅内存态，不持久化）；绑定 agent 时复用实现「绑定即解锁」。
  const [applyCode, setApplyCode] = useState<string | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const myAgents = allAgents.filter(a => myAgentIds.has(a.id))
  const walletByAgent = new Map(wallets.map(w => [w.agent_id, w]))

  const handleBind = async (agentId: number) => {
    if (!applied) return
    setBusy(agentId)
    setActionError(null)
    try {
      // 带上申请时的验证码 → 绑定即解锁付款会话
      await bind(agentId, applied.email, applied.address, applyCode ?? undefined)
    } catch (err: any) {
      if (err?.bound) {
        // 绑定已生效但验证码未通过（过期/错误）——提示用户稍后单独解锁
        setActionError(t('userAgentWallets.boundButCodeInvalid', { message: err.message }))
      } else {
        setActionError(err instanceof Error ? err.message : t('userAgentWallets.bindFailed'))
      }
    } finally {
      setBusy(null)
    }
  }

  const handleUnbind = async (agentId: number) => {
    if (!window.confirm(t('userAgentWallets.confirmUnbind'))) return
    setBusy(agentId)
    setActionError(null)
    try {
      await unbind(agentId)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('userAgentWallets.unbindFailed'))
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
          <h2 className="heading-md mb-3">{t('userAgentWallets.connectTitle')}</h2>
          <p className="body text-text-muted">{t('userAgentWallets.connectDesc')}</p>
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
              {t('userAgentWallets.title')}
            </h1>
            <p className="body text-text-secondary mt-1">
              {t('userAgentWallets.desc')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <WalletConnect />
            <Link href="/user/chat" className="btn-secondary text-sm py-2"><Brain className="w-4 h-4" /> {t('userAgentWallets.myAgents')}</Link>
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
                    {t('userAgentWallets.appliedTitle')}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-400/10 text-green-400">{t('userAgentWallets.available')}</span>
                  </div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {applied.email} · {short(applied.address)}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setApplyOpen(true)} className="btn-secondary text-xs py-2 px-3">
                  <RefreshCw className="w-3.5 h-3.5" /> {t('userAgentWallets.switchEmail')}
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
                  <div className="font-semibold">{t('userAgentWallets.notApplied')}</div>
                  <div className="text-xs text-text-muted mt-0.5">
                    {t('userAgentWallets.notAppliedDesc')}
                  </div>
                </div>
              </div>
              <button onClick={() => setApplyOpen(true)} className="btn-primary text-xs py-2 px-4">
                <Wallet className="w-3.5 h-3.5" /> {t('userAgentWallets.applyWallet')}
              </button>
            </div>
          )}
        </div>

        {/* Session Key 免确认自动代付（通用授权，不绑定具体任务） */}
        {userAddress && (
          <AgentWalletSessionKeyCard
            userAddress={userAddress}
            accessToken={accessToken}
            onChanged={() => reload()}
          />
        )}

        {/* 代付流水 */}
        <div className="glass-card">
          <div className="p-5 border-b border-white/5 flex justify-between items-center">
            <h2 className="font-semibold flex items-center gap-2"><Receipt className="w-4.5 h-4.5 text-accent-cyan" /> {t('userAgentWallets.payments')}</h2>
            <span className="text-[11px] text-text-muted">{t('userAgentWallets.paymentsDesc')}</span>
          </div>
          <div className="p-5">
            {paymentsLoading ? (
              <div className="flex items-center justify-center py-10"><Loader2 className="w-6 h-6 text-text-muted animate-spin" /></div>
            ) : payments.length === 0 ? (
              <div className="text-center py-10">
                <Receipt className="w-10 h-10 text-text-muted mx-auto mb-3 opacity-30" />
                <p className="text-text-muted text-sm">{t('userAgentWallets.noPayments')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-text-muted border-b border-white/5">
                      <th className="py-2 pr-4 font-medium">{t('userAgentWallets.colTime')}</th>
                      <th className="py-2 pr-4 font-medium">{t('userAgentWallets.colAgent')}</th>
                      <th className="py-2 pr-4 font-medium">{t('userAgentWallets.colAmount')}</th>
                      <th className="py-2 pr-4 font-medium">{t('userAgentWallets.colMethod')}</th>
                      <th className="py-2 font-medium">{t('userAgentWallets.colRef')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p, i) => (
                      <tr key={`${p.ref_id}-${i}`} className="border-b border-white/5 last:border-0">
                        <td className="py-2.5 pr-4 text-text-secondary whitespace-nowrap">{new Date(p.created_at).toLocaleString()}</td>
                        <td className="py-2.5 pr-4">{p.agent_name || t('userAgentWallets.agentNumber', { id: p.agent_id })}</td>
                        <td className="py-2.5 pr-4 font-mono text-text-primary">{formatOxa(p.amount_wei)}</td>
                        <td className="py-2.5 pr-4">
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-text-secondary">
                            {p.rail === 'mpc' ? t('userAgentWallets.methodMpc') : p.rail === 'sessionKey' ? t('userAgentWallets.methodSessionKey') : p.rail || t('userAgentWallets.methodX402')}
                          </span>
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-text-muted">{p.ref_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {actionError && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {actionError}
          </div>
        )}

        {/* 自有 Agent 绑定列表 */}
        <div className="glass-card">
          <div className="p-5 border-b border-white/5 flex justify-between items-center">
            <h2 className="font-semibold flex items-center gap-2"><Link2 className="w-4.5 h-4.5 text-accent-purple" /> {t('userAgentWallets.bindToOwnAgents')}</h2>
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
                <p className="text-text-secondary">{t('userAgentWallets.noAgentsDesc')}</p>
                <Link href="/marketplace" className="inline-block mt-4 btn-primary text-sm">{t('userAgentWallets.browseAgents')}</Link>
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
                            <div className="font-medium truncate">{agent.metadata?.name || t('userAgentWallets.agentNumber', { id: agent.id })}</div>
                            <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{agent.metadata?.description}</p>
                            <div className="flex flex-wrap gap-2 mt-2 text-xs">
                              {bound ? (
                                <span className={`px-2 py-0.5 rounded-full ${unlocked ? 'bg-green-400/10 text-green-400' : 'bg-yellow-400/10 text-yellow-400'}`}>
                                  {unlocked ? (
                                    <span className="flex items-center gap-1"><Unlock className="w-3 h-3" /> {t('userAgentWallets.unlockedAutoPay')}</span>
                                  ) : (
                                    <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> {t('userAgentWallets.boundLocked')}</span>
                                  )}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">{t('userAgentWallets.unbound')}</span>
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
                              title={!applied ? t('userAgentWallets.applyWalletFirst') : t('userAgentWallets.bindWalletTitle')}
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                              {applied ? t('userAgentWallets.bind') : t('userAgentWallets.applyWalletFirstShort')}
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
                                  {t('userAgentWallets.unlockPayment')}
                                </button>
                              )}
                              <button
                                onClick={() => handleUnbind(agent.id)}
                                disabled={isBusy}
                                className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                              >
                                <Unplug className="w-3.5 h-3.5" /> {t('userAgentWallets.unbind')}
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
                            <span className="ml-2">{t('userAgentWallets.sessionUntil', { date: new Date(w.session_expires_at).toLocaleString() })}</span>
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
          onApplied={(email, address, code) => {
            saveAppliedWallet(email, address)
            setApplied({ email, address })
            // 保留验证码（内存态）→ 后续绑定 agent 时「绑定即解锁」
            setApplyCode(code)
          }}
        />
      )}
      {unlockTarget !== null && (() => {
        const agent = myAgents.find(a => a.id === unlockTarget)
        return (
          <UnlockModal
            agentName={agent?.metadata?.name || t('userAgentWallets.agentNumber', { id: unlockTarget })}
            onClose={() => setUnlockTarget(null)}
            onUnlock={handleUnlock}
          />
        )
      })()}
    </AppLayout>
  )
}
