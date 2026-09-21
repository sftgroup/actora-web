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

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount, useChainId, usePublicClient, useSwitchChain, useWalletClient } from 'wagmi'
import { Copy, ExternalLink, Loader2, RefreshCw, ShieldCheck, Sparkles, Wallet, Zap } from 'lucide-react'
import { encodeFunctionData, formatUnits, parseAbi, parseUnits, type Address } from 'viem'
import { GATEWAY_URL } from '@/lib/gateway'
import { ERC20_ABI } from '@/abis/ERC20'
import {
  CHAIN_ID_BY_CHAIN,
  NATIVE_SYMBOL,
  ZERO_ADDRESS,
  parseSubscriptionChain,
  resolvePayTokenMeta,
} from '@/lib/contract-addresses'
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
  /** 当前订阅价格（最小单位），作为 session valueLimit/dailyLimit */
  planPriceWei: string
  /** 展示用价格标签，如 "0.001 OXA / period" 或 "5.0000 USDC / month" */
  priceDisplay: string
  /** 当前订阅是否 active（仅 active 可开启自动续订） */
  isActive: boolean
  expiresAt?: bigint
  /** 订阅所在链（oxachain / bsc / ethereum / base），缺省 oxachain。读写与充值都按它路由 */
  chain?: string
  /** 计划计价币：address(0) 或 'native' = 原生币；白名单稳定币地址 = ERC-20 计价（轨 A） */
  payToken?: string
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

export function AutoRenewCard({ agentId, planId, subscriptionId, planPriceWei, priceDisplay, isActive, expiresAt, chain, payToken }: AutoRenewCardProps) {
  const { t } = useTranslation()
  const { address } = useAccount()
  const { data: walletClient } = useWalletClient()
  const chainKey = parseSubscriptionChain(chain)
  const chainId = CHAIN_ID_BY_CHAIN[chainKey]
  const activeChainId = useChainId()
  const { switchChainAsync } = useSwitchChain()
  // 按订阅所在链读链上数据（余额 / 回执）：拿 OxaChain 的 client 读 BSC 订阅必然读空
  const publicClient = usePublicClient({ chainId })
  // 计价币元数据：payToken 为空 / ZERO_ADDRESS / 'native' = 该链原生币；白名单稳定币 = 其符号与精度。
  // 轨 A（ERC-20 计价）：payToken 非零时合约按 plan.price 走 safeTransferFrom pull，
  // 所以「余额」是该 token 的余额而非原生币，价格与授权额度都必须按 token 精度展示。
  // resolvePayTokenMeta 每次调用都返回新对象，直接列入依赖会让 effect 每帧重跑
  // （触发重复链上读取）→ 按原始入参 useMemo 固化引用，值不变则引用不变。
  const payMeta = useMemo(() => resolvePayTokenMeta(payToken, chainKey), [payToken, chainKey])
  const isTokenPlan = !!payMeta && payMeta.address !== ZERO_ADDRESS
  const priceDecimals = payMeta?.decimals ?? 18
  const priceSymbol = payMeta?.symbol ?? (NATIVE_SYMBOL[chainKey] ?? 'OXA')
  const nativeSymbol = NATIVE_SYMBOL[chainKey] ?? 'OXA'
  // lazy: 只有用户点击时才请求 gateway JWT（避免进页面就弹签名）
  const { accessToken, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [step, setStep] = useState<Step>('idle')
  const [row, setRow] = useState<AutoRenewRow | null>(null)
  const [draft, setDraft] = useState<EnableAutoRenewResult | null>(null)
  const [error, setError] = useState<string>('')
  const [info, setInfo] = useState<string>('')
  const [copied, setCopied] = useState(false)

  // —— 充值引导：三类资金各自金额（默认按 12 期估算）——
  // 「余额」按计划的计价币精度解析（USDC 6 位 / BSC USDC·USDT 18 位）；gas 与 escrow 恒为原生币。
  const [balanceAmount, setBalanceAmount] = useState(() => formatUnits(BigInt(planPriceWei) * BigInt(12), priceDecimals))
  const [gasAmount, setGasAmount] = useState('0.02')
  const [escrowAmount, setEscrowAmount] = useState(() => formatUnits(AA_RELAY_SERVICE_FEE_WEI * BigInt(12), 18))
  const [topUpBusy, setTopUpBusy] = useState(false)
  const [topUpMsg, setTopUpMsg] = useState('')
  /** 智能账户持有的计价 token 余额（仅 ERC-20 计划：合约 pull 扣款的来源） */
  const [tokenBalance, setTokenBalance] = useState<bigint | null>(null)

  const refresh = useCallback(async (token: string) => {
    try {
      const rows = await listAutoRenew(token)
      // 必须按链匹配：subscription_id/plan_id 只在链内唯一，不同链的同号登记行是不同订阅
      const mine = rows.find(r => r.agent_id === agentId && r.plan_id === planId
        && (!r.chain || r.chain === chainKey)) ?? null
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
  }, [agentId, planId, isActive, chainKey])

  // 认证成功后加载状态
  useEffect(() => {
    if (accessToken) void refresh(accessToken)
  }, [accessToken, refresh])

  // 智能账户的计价 token 余额（仅 ERC-20 计划）。链上 pull 扣款看的是这个余额，
  // 与原生币余额（gas/relay）是两码事 —— 分开读、分开判「是否已充值」。
  useEffect(() => {
    let cancelled = false
    const account = row?.account_address
    if (!isTokenPlan || !payMeta || !account || !publicClient) {
      setTokenBalance(null)
      return
    }
    publicClient
      .readContract({
        address: payMeta.address,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [account as Address],
      })
      .then(b => { if (!cancelled) setTokenBalance(b as bigint) })
      .catch(() => { if (!cancelled) setTokenBalance(null) })
    return () => { cancelled = true }
  }, [isTokenPlan, payMeta, row?.account_address, row?.renew_count, publicClient])

  // —— 开启：创建 session + 部署账户，返回 enable digest ——
  // L12 自愈：若账户链上残留旧 session（Kernel v3 单 session），先 eth_sign
  // disable UserOp 上链撤销，再重跑 enable 生成新 digest（撤销推进 currentNonce，
  // 必须先撤销后生成 digest，不能在同一轮 confirm 里做两笔）。
  const handleEnable = async () => {
    if (!accessToken) { setError(t('autoRenewCard.pleaseSignIn')); setStep('error'); return }
    setError(''); setInfo(''); setStep('enabling')
    try {
      let draft = await enableAutoRenew(accessToken, {
        agentId, planId, subscriptionId, planPriceWei, chain: chainKey,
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
          agentId, planId, chain: chainKey,
          disableUserOpHash: draft.disableUserOpHash,
          ownerSignature: revokeSig,
          // L12 残留兜底：登记表行被清空时网关仍能定位旧 session
          accountAddress: draft.accountAddress,
          sessionId: draft.disableSessionId,
        })
        draft = await enableAutoRenew(accessToken, {
          agentId, planId, subscriptionId, planPriceWei, chain: chainKey,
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
      const result = await confirmAutoRenew(accessToken, { agentId, planId, ownerSignature: signature, chain: chainKey })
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
      const res = await disableAutoRenew(accessToken, { agentId, planId, chain: chainKey })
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
            agentId, planId, chain: chainKey,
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
      await resumeAutoRenew(accessToken, { agentId, planId, chain: chainKey })
      setStep('enabled')
      setInfo(t('autoRenewCard.resumedInfo'))
      setRow(prev => prev ? { ...prev, renew_status: 'enabled', paused_reason: null, paused_at: null } : prev)
    } catch (e: any) {
      setStep('paused')
      setError(e?.message ?? String(e))
    }
  }

  // —— 充值：EOA 一笔 tx 给智能账户入账（REQ-1 depositFor / EP.depositTo / native 转账 / ERC-20 transfer）——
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
    // 「余额」按计划的计价精度解析（USDC 6 位 / BSC USDC·USDT 18 位）；gas 与 escrow 恒为原生币 18 位。
    const decimals = kind === 'balance' ? priceDecimals : 18
    let value: bigint
    try {
      value = parseUnits(amountStr, decimals)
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
      // 智能账户在**订阅所在链**上，钱包不在该链时先切换 —— 否则会在错链上转出（甚至静默成功却毫无作用）。
      if (activeChainId !== chainId) {
        await switchChainAsync({ chainId })
      }
      let hash: `0x${string}`
      if (kind === 'balance' && isTokenPlan && payMeta) {
        // 轨 A：合约按 plan.price 走 safeTransferFrom pull，「余额」必须是**该 ERC-20**。
        // 转原生币对 token 计划的续订扣款毫无作用（旧实现的真实缺口）。
        hash = await walletClient.sendTransaction({
          to: payMeta.address,
          data: encodeFunctionData({
            abi: ERC20_ABI,
            functionName: 'transfer',
            args: [row.account_address as Address, value],
          }),
        })
      } else {
        const to = (kind === 'escrow' ? AA_ESCROW_ADDRESS : kind === 'gas' ? AA_ENTRYPOINT_V07 : row.account_address) as `0x${string}`
        const data = kind === 'escrow'
          ? encodeFunctionData({ abi: parseAbi(['function depositFor(address user) external payable']), functionName: 'depositFor', args: [row.account_address as `0x${string}`] })
          : kind === 'gas'
            ? encodeFunctionData({ abi: parseAbi(['function depositTo(address account) external payable']), functionName: 'depositTo', args: [row.account_address as `0x${string}`] })
            : undefined
        hash = await walletClient.sendTransaction({ to, data, value })
      }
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
  const nativeFunded = (nativeWei ?? BigInt(0)) > BigInt(0) || (epDeposit ?? BigInt(0)) > BigInt(0)
  // 轨 A：token 计划的「余额」判据是**该 token 的余额**（合约 pull 扣一期价格），
  // 原生币余额只覆盖 gas/relay，两者必须分开判，否则会误判「已充值」。
  const tokenFunded = !isTokenPlan || (tokenBalance ?? BigInt(0)) >= BigInt(planPriceWei || '0')
  const funded = nativeFunded && tokenFunded
  const escrowFunded = (escrowWei ?? BigInt(0)) >= escrowFeeThreshold
  // 12 期估算 = 订阅价×12（计价币）+ relay 服务费×12（原生币，gas 缓冲 0.02 另计）。
  // token 计划下两者币种不同，必须分别标注，不能相加成一个数字。
  const priceEstimate = BigInt(planPriceWei) * BigInt(12)
  const feeEstimate = AA_RELAY_SERVICE_FEE_WEI * BigInt(12)
  const topUpEstimateText = isTokenPlan
    ? `${formatUnits(priceEstimate, priceDecimals)} ${priceSymbol} + ${formatUnits(feeEstimate, 18)} ${nativeSymbol}`
    : `${formatUnits(priceEstimate + feeEstimate, 18)} ${nativeSymbol}`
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
              {row.renew_fail_count != null && <span className="text-xs text-text-muted">· {t('autoRenewCard.consecutiveFailures', { count: row.renew_fail_count })}</span>}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-green-400">
              <ShieldCheck className="w-4 h-4" /> {t('autoRenewCard.enabled')}
              <span className="text-xs text-text-muted">· {t('autoRenewCard.renewedCount', { count: row.renew_count ?? 0 })}</span>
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
              <span>{t('autoRenewCard.balanceLabel')}: <span className={`font-mono ${nativeFunded ? 'text-text-secondary' : 'text-red-400/80'}`}>{nativeWei != null ? formatUnits(nativeWei, 18) : '—'} {nativeSymbol}</span></span>
              <span>{t('autoRenewCard.gasDepositLabel')}: <span className={`font-mono ${nativeFunded ? 'text-text-secondary' : 'text-red-400/80'}`}>{epDeposit != null ? formatUnits(epDeposit, 18) : '—'} {nativeSymbol}</span></span>
              <span>{t('autoRenewCard.serviceEscrowLabel')}: <span className={`font-mono ${escrowFunded ? 'text-text-secondary' : 'text-red-400/80'}`}>{escrowWei != null ? formatUnits(escrowWei, 18) : '—'} {nativeSymbol}</span></span>
              {/* 轨 A：token 计划真正决定续订能否扣款的是智能账户的该 token 余额 */}
              {isTokenPlan && (
                <span>{t('autoRenewCard.tokenBalanceLabel', { symbol: priceSymbol })}: <span className={`font-mono ${tokenFunded ? 'text-text-secondary' : 'text-red-400/80'}`}>{tokenBalance != null ? formatUnits(tokenBalance, priceDecimals) : '—'} {priceSymbol}</span></span>
              )}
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
                  {t('autoRenewCard.needsFunds', { amount: topUpEstimateText, count: 12 })}
                </span>
              </div>
              <TopUpRow
                label={t('autoRenewCard.topUpBalance')}
                desc={isTokenPlan
                  ? t('autoRenewCard.topUpBalanceTokenDesc', { symbol: priceSymbol })
                  : t('autoRenewCard.topUpBalanceDesc', { symbol: nativeSymbol })}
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
          {t('autoRenewCard.off')}{row?.renew_count ? ` ${t('autoRenewCard.previouslyRenewed', { count: row.renew_count })}` : ''}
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
