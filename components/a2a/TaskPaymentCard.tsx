// ---------------------------------------------------------------------------
// Actora — TaskPaymentCard Component
// ---------------------------------------------------------------------------
// /a2a 页 awaiting_payment 任务的付款面板：显示应付金额/收款方，按 gateway
// 下发的 payment_pay_options 提供「预存充值并恢复」与「Session Key 自动扣费」
// （SessionKeyAuthorizeCard）两条付款路径。与聊天页 OnchainApprovalModal 的
// 付款卡片同构（AItrader REQ-2）。
// ---------------------------------------------------------------------------

'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useWalletClient } from 'wagmi'
import { Loader2, Wallet, AlertCircle, ArrowRight } from 'lucide-react'
import { SessionKeyAuthorizeCard } from '@/components/a2a/SessionKeyAuthorizeCard'
import { formatOxa } from '@/lib/format'

// InfraXEscrow.deposit()（payable，无参，emit Deposited 事件）— 金库充值调用。
const ESCROW_DEPOSIT_ABI = [
  {
    name: 'deposit',
    type: 'function',
    stateMutability: 'payable',
    inputs: [],
    outputs: [],
  },
] as const

interface Props {
  gatewayUrl: string
  taskId: number
  payTo: string
  priceWei: string
  payOptions?: { prepay: boolean; sessionKey: boolean }
  userAddress?: string
  onResumed?: () => void
}

export function TaskPaymentCard({ gatewayUrl, taskId, payTo, priceWei, payOptions, userAddress, onResumed }: Props) {
  const { t } = useTranslation()
  const { data: walletClient } = useWalletClient()
  const [chain, setChain] = useState('oxachain')
  const [escrowAddress, setEscrowAddress] = useState<string | null>(null)
  // AItrader REQ-1 共存修法：Session Key 授权合约目标固定为 EOA payTo（config.x402PayTo，
  // 来自 /api/v1/x402/info 的 payTo），而非 task 的 payment_pay_to——配置 X402_ESCROW_ADDRESS
  // 时该值指向金库地址，worker 侧 resolveUserX402PaySession 要求 session contracts 含 EOA。
  // （与下方 useEffect 中读取 /x402/info 的注释一致，此为核心约束，勿改。）
  const [railPayTo, setRailPayTo] = useState<string | null>(null)
  const [balance, setBalance] = useState('0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)

  const requiredWei = BigInt(priceWei || '0')
  const balanceBig = BigInt(balance || '0')
  const missingWei = requiredWei > balanceBig ? requiredWei - balanceBig : BigInt(0)
  const balanceSufficient = balanceBig >= requiredWei

  // Load x402 rail info + user ledger balance.
  useEffect(() => {
    if (!userAddress) return
    let cancelled = false
    fetch(`${gatewayUrl}/api/v1/x402/info`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d || cancelled) return
        if (d.chain) setChain(d.chain)
        if (d.escrowAddress) setEscrowAddress(d.escrowAddress)
        if (d.payTo) setRailPayTo(d.payTo)
      })
      .catch(() => {})
    fetch(`${gatewayUrl}/api/v1/x402/balance?address=${userAddress}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.balanceWei && !cancelled) setBalance(d.balanceWei) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [gatewayUrl, userAddress])

  const resumeTask = useCallback(async () => {
    if (!userAddress) return
    const r = await fetch(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-End-User-Id': userAddress },
    })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || 'Resume failed')
    onResumed?.()
  }, [gatewayUrl, taskId, userAddress, onResumed])

  const topUpAndPay = useCallback(async () => {
    if (!walletClient || !payTo || !userAddress) return
    setBusy(true); setError(null); setTxHash(null)
    try {
      if (missingWei > BigInt(0)) {
        // escrow 金库已配置 → 调 escrow.deposit()（verify 走金库判定入账）；
        // 否则原生币直转 payTo（EOA）。
        let hash: `0x${string}`
        if (escrowAddress) {
          hash = await walletClient.writeContract({
            address: escrowAddress as `0x${string}`,
            abi: ESCROW_DEPOSIT_ABI,
            functionName: 'deposit',
            value: missingWei,
            account: walletClient.account!,
          })
        } else {
          hash = await walletClient.sendTransaction({
            to: payTo as `0x${string}`,
            value: missingWei,
            account: walletClient.account!,
          })
        }
        setTxHash(hash)
        const vRes = await fetch(`${gatewayUrl}/api/v1/x402/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ txHash: hash, chain }),
        })
        const vData = await vRes.json() as { error?: string }
        if (!vRes.ok) throw new Error(vData.error || 'verify failed')
      }
      await resumeTask()
    } catch (e: any) {
      setError(e.message || t('taskPaymentCard.payFailed'))
    } finally {
      setBusy(false)
    }
  }, [walletClient, payTo, userAddress, missingWei, escrowAddress, chain, gatewayUrl, resumeTask, t])

  return (
    <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 space-y-3 mt-2">
      <div className="flex items-center gap-2 text-sm font-medium text-yellow-300">
        <Wallet className="w-4 h-4" /> {t('taskPaymentCard.paymentRequired')}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-black/30 p-2">
          <div className="text-text-muted">{t('taskPaymentCard.amountDue')}</div>
          <div className="font-mono text-yellow-300 mt-0.5">{formatOxa(String(requiredWei))} OXA</div>
        </div>
        <div className="rounded-lg bg-black/30 p-2">
          <div className="text-text-muted">{t('taskPaymentCard.currentBalance')}</div>
          <div className={`font-mono mt-0.5 ${balanceSufficient ? 'text-green-400' : 'text-text-primary'}`}>{formatOxa(balance)} OXA</div>
        </div>
      </div>
      <div className="text-[11px] text-text-muted break-all">
        {t('taskPaymentCard.payToWallet')}：<span className="font-mono text-accent-cyan">{payTo}</span>
      </div>

      {error && (
        <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
        </div>
      )}
      {txHash && (
        <div className="rounded-lg bg-green-400/10 text-xs text-green-400 p-2">
          {t('taskPaymentCard.topUpSuccess', { tx: txHash.slice(0, 10) })}
        </div>
      )}

      {payOptions?.prepay !== false && (
        <button
          onClick={balanceSufficient ? resumeTask : topUpAndPay}
          disabled={busy || !walletClient || !userAddress}
          className="btn-primary text-sm py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
          {balanceSufficient
            ? t('taskPaymentCard.payDirect', { amount: formatOxa(String(requiredWei)) })
            : t('taskPaymentCard.topUpAndPay', { amount: formatOxa(String(missingWei)) })}
        </button>
      )}

      {payOptions?.sessionKey && (
        <SessionKeyAuthorizeCard
          gatewayUrl={gatewayUrl}
          taskId={taskId}
          payTo={railPayTo || payTo}
          priceWei={String(requiredWei)}
          userAddress={userAddress as `0x${string}` | undefined}
          onAuthorized={() => onResumed?.()}
        />
      )}
    </div>
  )
}
