// ---------------------------------------------------------------------------
// Actora — AutoRenewCard (ERC-4337 session-key auto-renew)
// ---------------------------------------------------------------------------
// One-time authorize (Kernel enable UserOp, signed with raw eth_sign of the
// enable digest) → Gateway renews the chain subscription with the session key.
// Flow: enable (session + deploy) → eth_sign(digest) → confirm → funded smart
// account. Requires the wallet to hold ETH for gas on the smart account.
// Lazy gateway auth: the wallet is asked to sign in (JWT) only when the user
// actually interacts with auto-renew, not on page load.
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount, usePublicClient, useWalletClient } from 'wagmi'
import { Copy, ExternalLink, Loader2, RefreshCw, ShieldCheck, Sparkles, Wallet, Zap } from 'lucide-react'
import { encodeFunctionData, parseAbi, parseEther } from 'viem'
import { GATEWAY_URL } from '@/lib/gateway'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import {
  AA_ENTRYPOINT_V07,
  AA_ESCROW_ADDRESS,
  AA_RELAY_SERVICE_FEE_WEI,
  listAutoRenew,
  enableAutoRenew,
  confirmAutoRenew,
  revokeAutoRenew,
  disableAutoRenew,
  resumeAutoRenew,
  type AutoRenewRow,
  type EnableAutoRenewResult,
} from '@/lib/auto-renew'

interface AutoRenewCardProps {
  agentId: number
  planId: number
  subscriptionId: number
  /** 当前订阅价格（wei），作为 session valueLimit/dailyLimit */
  planPriceWei: string
  /** 展示用价格标签，如 "0.001 OXA / period" */
  priceDisplay: string
  /** 当前订阅是否 active（仅 active 可开启自动续订） */
  isActive: boolean
  expiresAt?: bigint
}

type Step =
  | 'idle'
  | 'enabling'
  | 'pending-sign'
  | 'confirming'
  | 'enabled'
  | 'paused'
  | 'disabling'
  | 'disabled'
  | 'error'

export function AutoRenewCard({ agentId, planId, subscriptionId, planPriceWei, priceDisplay, isActive, expiresAt }: AutoRenewCardProps) {
  const { t } = useTranslation()
  const { address } = useAccount()
  const { data: walletClient } = useWalletClient()
  const publicClient = usePublicClient()
  // lazy: 只有用户点击时才请求 gateway JWT（避免进页面就弹签名）
  const { accessToken, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [step, setStep] = useState<Step>('idle')
  const [row, setRow] = useState<AutoRenewRow | null>(null)
  const [draft, setDraft] = useState<EnableAutoRenewResult | null>(null)
  const [error, setError] = useState<string>('')
  const [info, setInfo] = useState<string>('')
  const [copied, setCopied] = useState(false)

  // —— 充值引导：三类资金各自金额（OXA，默认按 12 期估算） ——
  const [balanceAmount, setBalanceAmount] = useState(() => formatWei(BigInt(planPriceWei) * BigInt(12)))
  const [gasAmount, setGasAmount] = useState('0.02')
  const [escrowAmount, setEscrowAmount] = useState(() => formatWei(AA_RELAY_SERVICE_FEE_WEI * BigInt(12)))
  const [topUpBusy, setTopUpBusy] = useState(false)
  const [topUpMsg, setTopUpMsg] = useState('')

  const refresh = useCallback(async (token: string) => {
    try {
      const rows = await listAutoRenew(token)
      const mine = rows.find(r => r.agent_id === agentId && r.plan_id === planId) ?? null
      setRow(mine)
      if (mine) {
        setStep(
          mine.renew_status === 'enabled' ? 'enabled' :
          mine.renew_status === 'paused' ? 'paused' :
          mine.renew_status === 'disabled' ? 'disabled' : 'pending-sign',
        )
      } else {
        setStep(isActive ? 'idle' : 'disabled')
      }
      setError('')
    } catch (e: any) {
      setStep('error')
      setError(e?.message ?? String(e))
    }
  }, [agentId, planId, isActive])

  // 认证成功后加载状态
  useEffect(() => {
    if (accessToken) void refresh(accessToken)
  }, [accessToken, refresh])

  // —— 开启：创建 session + 部署账户，返回 enable digest ——
  // L12 自愈：若账户链上残留旧 session（Kernel v3 单 session），先 eth_sign
  // disable UserOp 上链撤销，再重跑 enable 生成新 digest（撤销推进 currentNonce，
  // 必须先撤销后生成 digest，不能在同一轮 confirm 里做两笔）。
  const handleEnable = async () => {
    if (!accessToken) { setError(t('autoRenewCard.pleaseSignIn')); setStep('error'); return }
    setError(''); setInfo(''); setStep('enabling')
    try {
      let draft = await enableAutoRenew(accessToken, {
        agentId, planId, subscriptionId, planPriceWei,
      })
      if (draft.needsSessionRevoke) {
        if (!draft.disableUserOpHash || !walletClient || !address) {
          setStep('error')
          setError(t('autoRenewCard.oldSessionError'))
          return
        }
        setInfo(t('autoRenewCard.revokingPrevious'))
        const revokeSig = await walletClient.request({
          method: 'eth_sign',
          params: [address, draft.disableUserOpHash as `0x${string}`],
        })
        await revokeAutoRenew(accessToken, {
          agentId, planId,
          disableUserOpHash: draft.disableUserOpHash,
          ownerSignature: revokeSig,
          // L12 残留兜底：登记表行被清空时网关仍能定位旧 session
          accountAddress: draft.accountAddress,
          sessionId: draft.disableSessionId,
        })
        draft = await enableAutoRenew(accessToken, {
          agentId, planId, subscriptionId, planPriceWei,
        })
      }
      setDraft(draft)
      setStep('pending-sign')
      setInfo(t('autoRenewCard.smartAccountReady', { addr: `${draft.accountAddress.slice(0, 10)}…${draft.accountAddress.slice(-6)}` }))
    } catch (e: any) {
      setStep('error')
      setError(e?.message ?? String(e))
    }
  }

  // —— 授权：eth_sign 裸 ECDSA（Kernel ECDSA validator 需要，非 personal_sign）——
  const handleSignAndConfirm = async () => {
    if (!draft?.digest || !walletClient || !address) { setError(t('autoRenewCard.walletNotReady')); setStep('error'); return }
    if (!accessToken) { setError(t('autoRenewCard.notAuthenticated')); setStep('error'); return }
    setError(''); setStep('confirming')
    try {
      // 仅对 32 字节 digest 做 eth_sign；Kernel 的 enableDigest 是 EIP-712 digest，
      // validator 用 ecrecover(userOpHash, sig)，因此不能用 personal_sign(EIP-191)。
      const signature = await walletClient.request({
        method: 'eth_sign',
        params: [address, draft.digest as `0x${string}`],
      })
      const result = await confirmAutoRenew(accessToken, { agentId, planId, ownerSignature: signature })
      if (result.receiptSuccess) {
        setStep('enabled')
        setInfo(t('autoRenewCard.enabledInfo'))
        setRow(prev => prev ? { ...prev, renew_status: 'enabled', account_address: draft.accountAddress } : prev)
      } else {
        setError(t('autoRenewCard.userOpReverted', { op: result.userOpHash?.slice(0, 12) ?? '' }))
      }
    } catch (e: any) {
      setStep('error')
      setError(e?.message ?? String(e))
    }
  }

  // —— 停用：本地停用 + 链上撤销 session（L12：防残留导致 re-enable 失败）——
  const handleDisable = async () => {
    if (!accessToken) return
    if (!window.confirm(t('autoRenewCard.disableConfirm'))) return
    setError(''); setInfo(''); setStep('disabling')
    try {
      const res = await disableAutoRenew(accessToken, { agentId, planId })
      setStep('disabled')
      setInfo(t('autoRenewCard.disabledLocally'))
      setRow(prev => prev ? { ...prev, renew_status: 'disabled' } : prev)
      // 本地停用后链上 session 仍有效（网关仍可续订）——引导 owner 签名撤销上链。
      // 用户拒绝签名不视为 disable 失败：本地已停用，残留由下次 enable 自愈兜底。
      if (res.disableUserOpHash && walletClient && address) {
        try {
          setInfo(t('autoRenewCard.revokingSessionKey'))
          const sig = await walletClient.request({
            method: 'eth_sign',
            params: [address, res.disableUserOpHash as `0x${string}`],
          })
          const r = await revokeAutoRenew(accessToken, {
            agentId, planId,
            disableUserOpHash: res.disableUserOpHash,
            ownerSignature: sig,
          })
          setInfo(r.revoked
            ? t('autoRenewCard.disabledAndRevoked')
            : t('autoRenewCard.disabledLocalRevokePending'))
        } catch {
          setInfo(t('autoRenewCard.disabledLocalSessionStays'))
        }
      }
    } catch (e: any) {
      setStep('error')
      setError(e?.message ?? String(e))
    }
  }

  // —— 恢复：充值后恢复被暂停（失败护栏/资金不足）的自动续订 ——
  const handleResume = async () => {
    if (!accessToken) { setError(t('autoRenewCard.pleaseSignIn')); setStep('error'); return }
    setError(''); setInfo(''); setStep('enabling')
    try {
      await resumeAutoRenew(accessToken, { agentId, planId })
      setStep('enabled')
      setInfo(t('autoRenewCard.resumedInfo'))
      setRow(prev => prev ? { ...prev, renew_status: 'enabled', paused_reason: null, paused_at: null } : prev)
    } catch (e: any) {
      setStep('paused')
      setError(e?.message ?? String(e))
    }
  }

  // —— 充值：EOA 一笔 tx 给智能账户入账（REQ-1 depositFor / EP.depositTo / native 转账）——
  const doTopUp = async (kind: 'balance' | 'gas' | 'escrow') => {
    if (!walletClient || !publicClient || !address || !row?.account_address) {
      setError(t('autoRenewCard.walletNotConnected'))
      return
    }
    if (!accessToken) {
      setError(t('autoRenewCard.pleaseSignIn'))
      return
    }
    const amountStr = kind === 'balance' ? balanceAmount : kind === 'gas' ? gasAmount : escrowAmount
    let value: bigint
    try {
      value = parseEther(amountStr)
    } catch {
      setError(t('autoRenewCard.invalidAmount'))
      return
    }
    if (value <= BigInt(0)) {
      setError(t('autoRenewCard.amountMustBePositive'))
      return
    }
    setError('')
    const fundLabel = kind === 'escrow' ? t('autoRenewCard.fundEscrow') : kind === 'gas' ? t('autoRenewCard.fundGas') : t('autoRenewCard.fundBalance')
    setTopUpMsg(t('autoRenewCard.topUpPending', { fund: fundLabel }))
    setTopUpBusy(true)
    try {
      const to = (kind === 'escrow' ? AA_ESCROW_ADDRESS : kind === 'gas' ? AA_ENTRYPOINT_V07 : row.account_address) as `0x${string}`
      const data = kind === 'escrow'
        ? encodeFunctionData({ abi: parseAbi(['function depositFor(address user) external payable']), functionName: 'depositFor', args: [row.account_address as `0x${string}`] })
        : kind === 'gas'
          ? encodeFunctionData({ abi: parseAbi(['function depositTo(address account) external payable']), functionName: 'depositTo', args: [row.account_address as `0x${string}`] })
          : undefined
      const hash = await walletClient.sendTransaction({ to, data, value })
      setTopUpMsg(t('autoRenewCard.waitingOnchain'))
      await publicClient.waitForTransactionReceipt({ hash })
      await refresh(accessToken)
      setTopUpMsg(t('autoRenewCard.topUpConfirmed'))
    } catch (e: any) {
      if (/user rejected|denied|reject/i.test(e?.shortMessage ?? e?.message ?? '')) {
        setTopUpMsg(t('autoRenewCard.topUpCancelled'))
      } else {
        setTopUpMsg('')
        setError(e?.shortMessage ?? e?.message ?? String(e))
      }
    } finally {
      setTopUpBusy(false)
    }
  }

  // —— 一键充值全部三类资金（顺序执行：escrow → balance → gas）——
  const doTopUpAll = async () => {
    for (const kind of ['escrow', 'balance', 'gas'] as const) {
      await doTopUp(kind)
    }
  }

  const copyAccount = async () => {
    if (!row?.account_address) return
    try { await navigator.clipboard.writeText(row.account_address); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch {}
  }

  const nativeWei = row?.funding ? BigInt(row.funding.nativeWei) : null
  const epDeposit = row?.funding ? BigInt(row.funding.epDepositWei) : null
  const escrowWei = row?.funding ? BigInt(row.funding.escrowWei) : null
  // relay A-10 服务费阈值（实测 ~0.00246 OXA/次，与网关 AA_RELAY_SERVICE_FEE_WEI 对齐）
  const escrowFeeThreshold = AA_RELAY_SERVICE_FEE_WEI
  const funded = (nativeWei ?? BigInt(0)) > BigInt(0) || (epDeposit ?? BigInt(0)) > BigInt(0)
  const escrowFunded = (escrowWei ?? BigInt(0)) >= escrowFeeThreshold
  // 12 期估算总额 = 订阅价×12 + relay 服务费×12（gas 缓冲 0.02 OXA 另计）
  const topUpEstimateWei = BigInt(planPriceWei) * BigInt(12) + AA_RELAY_SERVICE_FEE_WEI * BigInt(12)
  const expiresDate = expiresAt ? new Date(Number(expiresAt) * 1000).toLocaleDateString() : null
  const isEnabled = step === 'enabled' || row?.renew_status === 'enabled'
  const isPaused = step === 'paused' || row?.renew_status === 'paused'
  const isEnabling = step === 'enabling'
  const isConfirming = step === 'confirming'
  const isDisabling = step === 'disabling'

  // 未认证：先签名登录 gateway
  if (!accessToken && !authLoading) {
    return (
      <div className="glass-card p-6 rounded-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent-purple" /> {t('autoRenewCard.title')}
          </h3>
        </div>
        <p className="text-xs text-text-muted leading-relaxed">
          {t('autoRenewCard.unauthDesc', { price: priceDisplay })}
        </p>
        <button onClick={() => void authenticate()} className="btn-primary text-sm px-6 py-2">
          {authLoading ? <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('autoRenewCard.signingIn')}</span> : t('autoRenewCard.signInToManage')}
        </button>
      </div>
    )
  }

  if (authLoading && !accessToken) {
    return (
      <div className="glass-card p-6 rounded-2xl flex items-center gap-3 text-sm text-text-muted">
        <Loader2 className="w-4 h-4 animate-spin" /> {t('autoRenewCard.signingIn')}
      </div>
    )
  }

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-accent-purple" /> {t('autoRenewCard.title')}
        </h3>
        <button onClick={() => accessToken && void refresh(accessToken)} className="text-text-muted hover:text-text-secondary transition-colors" title={t('autoRenewCard.refreshStatus')}>
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-text-muted leading-relaxed">
        {t('autoRenewCard.desc', { price: priceDisplay })}
      </p>

      {/* 已开启/已暂停：状态 + 智能账户 + 三类资金 + 充值引导 */}
      {(isEnabled || isPaused) && row?.account_address && (
        <div className="space-y-3">
          {isPaused ? (
            <div className="flex items-center gap-2 text-sm text-amber-400">
              <Wallet className="w-4 h-4" /> {t('autoRenewCard.paused')}
              {row.renew_fail_count != null && <span className="text-xs text-text-muted">· {t('autoRenewCard.consecutiveFailures', { n: row.renew_fail_count })}</span>}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-green-400">
              <ShieldCheck className="w-4 h-4" /> {t('autoRenewCard.enabled')}
              <span className="text-xs text-text-muted">· {t('autoRenewCard.renewedCount', { n: row.renew_count ?? 0 })}</span>
              {row.last_renew_at && <span className="text-xs text-text-muted">· {t('autoRenewCard.lastRenewal', { date: new Date(row.last_renew_at).toLocaleDateString() })}</span>}
            </div>
          )}

          <div className="rounded-xl bg-white/5 border border-white/5 p-3 space-y-2">
            <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('autoRenewCard.smartAccountLabel')}</div>
            <div className="flex items-center gap-2">
              <code className="font-mono text-xs text-text-primary break-all flex-1">{row.account_address}</code>
              <button onClick={copyAccount} className="text-text-muted hover:text-text-secondary shrink-0" title={t('autoRenewCard.copyAddress')}>
                <Copy className="w-3.5 h-3.5" />
                {copied && <span className="sr-only">{t('autoRenewCard.copied')}</span>}
              </button>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
              <span>{t('autoRenewCard.balanceLabel')}: <span className={`font-mono ${funded ? 'text-text-secondary' : 'text-red-400/80'}`}>{nativeWei != null ? formatWei(nativeWei) : '—'}</span></span>
              <span>{t('autoRenewCard.gasDepositLabel')}: <span className={`font-mono ${funded ? 'text-text-secondary' : 'text-red-400/80'}`}>{epDeposit != null ? formatWei(epDeposit) : '—'}</span></span>
              <span>{t('autoRenewCard.serviceEscrowLabel')}: <span className={`font-mono ${escrowFunded ? 'text-text-secondary' : 'text-red-400/80'}`}>{escrowWei != null ? formatWei(escrowWei) : '—'}</span></span>
            </div>
          </div>

          {isPaused && row.paused_reason && (
            <div className="rounded-xl bg-amber-400/5 border border-amber-400/15 p-3 text-xs text-amber-300/90">
              {t('autoRenewCard.pausedReason', { reason: row.paused_reason })}
            </div>
          )}

          {/* 充值引导（REQ-1 depositFor：EOA 一键给智能账户入账三类资金） */}
          {(!funded || !escrowFunded) && (
            <div className="rounded-xl bg-amber-400/5 border border-amber-400/15 p-3 text-xs space-y-3">
              <div className="flex gap-2 items-start text-amber-300/90">
                <Wallet className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  {t('autoRenewCard.needsFunds', { amount: formatWei(topUpEstimateWei) })}
                </span>
              </div>
              <TopUpRow
                label={t('autoRenewCard.topUpBalance')}
                desc={t('autoRenewCard.topUpBalanceDesc')}
                value={balanceAmount}
                onChange={setBalanceAmount}
                onTopUp={() => void doTopUp('balance')}
                busy={topUpBusy}
              />
              <TopUpRow
                label={t('autoRenewCard.topUpGas')}
                desc={t('autoRenewCard.topUpGasDesc')}
                value={gasAmount}
                onChange={setGasAmount}
                onTopUp={() => void doTopUp('gas')}
                busy={topUpBusy}
              />
              <TopUpRow
                label={t('autoRenewCard.topUpEscrow')}
                desc={t('autoRenewCard.topUpEscrowDesc')}
                value={escrowAmount}
                onChange={setEscrowAmount}
                onTopUp={() => void doTopUp('escrow')}
                busy={topUpBusy}
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => void doTopUpAll()}
                  disabled={topUpBusy}
                  className="btn-primary text-xs px-4 py-2 disabled:opacity-40 flex items-center gap-1.5"
                >
                  {topUpBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  {t('autoRenewCard.topUpAll')}
                </button>
                {isPaused && <span className="text-amber-200/70">{t('autoRenewCard.resumeBelowHint')}</span>}
              </div>
              {topUpMsg && <div className="text-amber-200/80">{topUpMsg}</div>}
              <p className="text-amber-200/50">{t('autoRenewCard.topUpLiveHint')}</p>
            </div>
          )}
          {expiresDate && <div className="text-xs text-text-muted">{t('autoRenewCard.periodEnds', { date: expiresDate })}</div>}
        </div>
      )}

      {/* 等待签名：展示 digest + 授权按钮 */}
      {step === 'pending-sign' && draft && (
        <div className="space-y-3">
          <div className="rounded-xl bg-accent-purple/5 border border-accent-purple/15 p-3 space-y-2 text-xs">
            <div className="text-text-secondary font-medium">{t('autoRenewCard.enableRequestReady')}</div>
            <div className="text-text-muted break-all"><span className="text-text-secondary">{t('autoRenewCard.accountLabel')} </span><code className="font-mono">{draft.accountAddress}</code></div>
            <div className="text-text-muted break-all"><span className="text-text-secondary">{t('autoRenewCard.digestLabel')} </span><code className="font-mono">{draft.digest.slice(0, 18)}…{draft.digest.slice(-6)}</code></div>
            <div className="text-text-muted">{t('autoRenewCard.limitLabel', { price: priceDisplay })} · {t('autoRenewCard.validUntil', { date: new Date(Number(draft.validUntil) * 1000).toLocaleDateString() })}</div>
          </div>
          <div className="flex gap-3">
            <button onClick={() => void handleSignAndConfirm()} disabled={isConfirming} className="btn-primary text-sm px-6 py-2 disabled:opacity-40">
              {isConfirming ? <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('autoRenewCard.confirming')}</span> : t('autoRenewCard.signAndEnable')}
            </button>
            <button onClick={() => { setDraft(null); setStep('idle') }} className="btn-secondary text-sm px-6 py-2">{t('autoRenewCard.cancel')}</button>
          </div>
          <p className="text-[11px] text-text-muted">
            {t('autoRenewCard.signHint')}
          </p>
        </div>
      )}

      {/* 操作按钮 */}
      {step === 'idle' && isActive && (
        <button onClick={() => void handleEnable()} disabled={isEnabling} className="btn-primary text-sm px-6 py-2 disabled:opacity-40">
          {isEnabling ? <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('autoRenewCard.preparing')}</span> : t('autoRenewCard.enable')}
        </button>
      )}
      {(isEnabled || isPaused) && (
        <div className="flex gap-3 flex-wrap">
          {isPaused && (
            <button onClick={() => void handleResume()} disabled={isEnabling} className="btn-primary text-sm px-6 py-2 disabled:opacity-40">
              {isEnabling ? <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('autoRenewCard.resuming')}</span> : t('autoRenewCard.resume')}
            </button>
          )}
          <button onClick={() => void handleDisable()} disabled={isDisabling} className="btn-secondary text-sm px-6 py-2 text-red-400/80 disabled:opacity-40">
            {isDisabling ? t('autoRenewCard.disabling') : t('autoRenewCard.disable')}
          </button>
        </div>
      )}
      {step === 'disabled' && (
        <div className="text-xs text-text-muted flex items-center gap-2">
          {t('autoRenewCard.off')}{row?.renew_count ? ` ${t('autoRenewCard.previouslyRenewed', { n: row.renew_count })}` : ''}
          {isActive && (
            <button onClick={() => void handleEnable()} className="text-accent-purple hover:underline">{t('autoRenewCard.reEnable')}</button>
          )}
        </div>
      )}

      {/* 提示 / 错误 */}
      {info && <div className="text-xs text-green-400/90">{info}</div>}
      {error && (
        <div className="text-xs text-red-400/90 flex items-start gap-2">
          <span>⚠ {error}</span>
          {accessToken && <button onClick={() => void refresh(accessToken)} className="underline shrink-0">{t('autoRenewCard.retry')}</button>}
        </div>
      )}

      {row?.last_renew_err && (
        <div className="text-[11px] text-red-400/70">{t('autoRenewCard.lastRenewalError', { error: row.last_renew_err })}</div>
      )}

      <div className="flex items-center gap-1.5 text-[11px] text-text-muted/60">
        {t('autoRenewCard.poweredBy')} — <ExternalLink className="w-3 h-3" /> {t('autoRenewCard.signOncePayMany')}
      </div>
    </div>
  )
}

/** 简易 wei → 可读金额（≤6 位小数） */
function formatWei(wei: bigint): string {
  if (wei === BigInt(0)) return '0'
  const scale = BigInt(10) ** BigInt(18)
  const whole = wei / scale
  const frac = wei % scale
  if (frac === BigInt(0)) return whole.toString()
  const fracStr = frac.toString().padStart(18, '0').replace(/0+$/, '').slice(0, 6)
  return `${whole}.${fracStr}`
}

/** 充值行：金额输入 + 单个充值按钮（EOA 签名一笔 tx） */
function TopUpRow(props: {
  label: string
  desc: string
  value: string
  onChange: (v: string) => void
  onTopUp: () => void
  busy: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-0">
        <div className="text-amber-300/90">{props.label}</div>
        <div className="text-[10px] text-amber-200/50 truncate">{props.desc}</div>
      </div>
      <input
        type="number"
        min="0"
        step="any"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        disabled={props.busy}
        className="w-24 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 font-mono text-xs text-text-primary disabled:opacity-40"
        aria-label={props.label}
      />
      <button
        onClick={props.onTopUp}
        disabled={props.busy}
        className="btn-secondary text-xs px-3 py-1.5 shrink-0 disabled:opacity-40"
      >
        {t('autoRenewCard.topUpButton')}
      </button>
    </div>
  )
}
