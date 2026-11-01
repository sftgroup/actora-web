// ---------------------------------------------------------------------------
// Actora — OnchainApprovalModal Component
// ---------------------------------------------------------------------------
// Rail: onchain. The agent requested an auditable / settled A2A delegation in
// the conversation; the USER's own wallet must create the task on-chain (they
// pay the gas and become the on-chain client — the contract records
// clientAddress = msg.sender). The gateway never signs.
//
// Flow: 确认上链 → wagmi createTask (user wallet) → receipt → parse taskId
//        from the TaskCreated event log → subscribe gateway task SSE stream
//        (fallback: poll) for processing status.
//
// awaiting_payment (status=4): the worker suspended the task because the payer
// has no spend-session authorization (or it is over limit). 2026-10-23: the
// prepaid x402 balance ledger is gone — the modal now offers a one-time Keel v1
// session authorization (enable → owner signs digest → confirm), then resume;
// the gateway pays per call with the session key. 改为订阅 remains as an exit.
// ---------------------------------------------------------------------------

'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount, useWriteContract, useWaitForTransactionReceipt } from 'wagmi'
import { Loader2, Check, AlertCircle, ExternalLink, Zap, Wallet, ArrowRight } from 'lucide-react'
import { A2A_CREATE_TASK_ABI } from '@/abis/A2AProtocol'
import type { OnChainApprovalPayload } from '@/hooks/useAgentChat'
import { A2A_PROTOCOL_ADDRESS } from '@/lib/contract-addresses'
import { SessionKeyAuthorizeCard } from '@/components/a2a/SessionKeyAuthorizeCard'
import { formatOxa, shortAddress } from '@/lib/format'
import Link from 'next/link'

type TaskStatus = {
  status: number
  output_data?: string
  error_message?: string
  payment_amount_wei?: string
  payment_pay_to?: string
  payment_target_agent_id?: number
  /** 082：按次结算代币（USDC 合约地址）；NULL = 历史原生币任务。 */
  payment_token?: string | null
  /** 082：按次权威单价（美元美分），优先用于展示。 */
  payment_price_usd_cents?: number | null
  /** AItrader REQ-2：挂起时可用的付款选项（由 5s 轮询的 task-result 返回）。 */
  payment_pay_options?: { prepay: boolean; sessionKey: boolean }
}

interface OnchainApprovalModalProps {
  approval: OnChainApprovalPayload
  gatewayUrl: string
  /** 网关 JWT —— session 授权（spend-policy/session）需要鉴权。 */
  accessToken?: string | null
  onClose: () => void
}

const STATUS_LABEL: Record<number, string> = {
  0: 'pending', 1: 'processing', 2: 'completed', 3: 'failed', 4: 'awaiting_payment',
}

// 状态阶段序：pending(0) < processing(1) == awaiting_payment(4) < 终态(2/3)。
// processing 与 awaiting_payment 归为同一在途阶段——付款成功后 resume 会合法地
// 从 4 回到 1（resumeTask / SessionKey 授权都本地写 applyStatus({status:1})），
// 同秩即可放行该回退；而陈旧事件（如已 completed 后迟到的 pending/processing）
// 因秩更低会被挡下。终态 2/3 不可逆，且不允许互相改写。
const STATUS_RANK: Record<number, number> = { 0: 0, 1: 1, 4: 1, 2: 2, 3: 2 }

export function OnchainApprovalModal({ approval, gatewayUrl, accessToken, onClose }: OnchainApprovalModalProps) {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const { writeContractAsync, isPending: isSigning } = useWriteContract()

  const [txHash, setTxHash] = useState<`0x${string}` | null>(null)
  const [taskId, setTaskId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [agentName, setAgentName] = useState<string | null>(null)
  const [gwStatus, setGwStatus] = useState<TaskStatus | null>(null)

  // ── Payment card state (awaiting_payment) ──────────────────────────────
  const [payBusy, setPayBusy] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)

  const isAwaitingPayment = gwStatus?.status === 4

  // Fetch the target agent's display name (public gateway endpoint).
  useEffect(() => {
    let cancelled = false
    fetch(`${gatewayUrl}/api/v1/agents/${approval.targetAgentId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(a => { if (a && !cancelled) setAgentName(a.name || `Agent #${approval.targetAgentId}`) })
      .catch(() => { /* name is optional */ })
    return () => { cancelled = true }
  }, [gatewayUrl, approval.targetAgentId])

  // Confirm + sign the transaction (the user's wallet pays the gas).
  const handleConfirm = useCallback(async () => {
    setError(null)
    try {
      const hash = await writeContractAsync({
        address: A2A_PROTOCOL_ADDRESS,
        abi: [A2A_CREATE_TASK_ABI],
        functionName: 'createTask',
        args: [BigInt(approval.targetAgentId), approval.taskType, approval.inputData],
      })
      setTxHash(hash)
    } catch (err: any) {
      const msg = err?.message || String(err)
      if (msg.includes('User rejected') || msg.includes('denied') || msg.includes('rejected')) {
        setError(t('onchainApprovalModal.userRejected'))
      } else if (msg.includes('insufficient funds')) {
        setError(t('onchainApprovalModal.insufficientGasFunds'))
      } else {
        setError(msg)
      }
    }
  }, [writeContractAsync, approval, t])

  const { data: receipt, isSuccess, isLoading: isConfirming } = useWaitForTransactionReceipt({ hash: txHash ?? undefined })

  // Parse taskId from the TaskCreated event log once the tx is mined.
  useEffect(() => {
    if (!isSuccess || !receipt) return
    for (const log of receipt.logs ?? []) {
      if (log.topics && log.topics.length >= 2) {
        try { setTaskId(Number(BigInt(log.topics[1]!))); break } catch { /* keep scanning */ }
      }
    }
  }, [isSuccess, receipt])

  const applyStatus = useCallback((data: TaskStatus) => {
    setGwStatus(prev => {
      if (!prev) return data
      const prevRank = STATUS_RANK[prev.status]
      const nextRank = STATUS_RANK[data.status]
      // 未识别的状态码不拦截，保持后端新增状态时的默认行为。
      if (prevRank === undefined || nextRank === undefined) return data
      // 已到终态：只允许同状态刷新字段，禁止 2↔3 互相改写。
      if (prevRank === 2) return data.status === prev.status ? data : prev
      // 新状态阶段更早 → 视为陈旧事件，保持当前状态，不倒退。
      if (nextRank < prevRank) return prev
      // 同阶段（含 processing ↔ awaiting_payment）或更靠前 → 采用新数据。
      return data
    })
  }, [])

  // Primary: subscribe to the gateway SSE event stream once we have a taskId.
  useEffect(() => {
    if (!taskId) return
    let es: EventSource | null = null
    try {
      es = new EventSource(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/events`)
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as TaskStatus
          if (data && typeof data.status === 'number') applyStatus(data)
        } catch { /* malformed */ }
      }
      es.onerror = () => { /* poller fallback below keeps working */ }
    } catch { /* EventSource unsupported → rely on polling */ }
    return () => { es?.close() }
  }, [taskId, gatewayUrl, applyStatus])

  // Fallback: poll the gateway for the async processing result.
  useEffect(() => {
    if (!taskId) return
    const timer = setInterval(async () => {
      try {
        const r = await fetch(`${gatewayUrl}/api/v1/a2a/task-result/${taskId}`)
        if (r.ok) {
          const data = await r.json()
          applyStatus(data)
          if (data.status === 2 || data.status === 3) clearInterval(timer)
        }
      } catch { /* transient */ }
    }, 5000)
    return () => clearInterval(timer)
  }, [taskId, gatewayUrl, applyStatus])

  const requiredWei = BigInt(gwStatus?.payment_amount_wei || '0')
  // 082：按次固定 USDC 结算 —— 优先展示美元单价；缺单价时按 USDC 6 位换算；
  // 仅历史原生币任务（无 payment_token）回落 BNB 展示。
  const amountDueText = typeof gwStatus?.payment_price_usd_cents === 'number' && gwStatus.payment_price_usd_cents > 0
    ? `$${(gwStatus.payment_price_usd_cents / 100).toFixed(2)} USDC`
    : gwStatus?.payment_token
      ? `${(Number(gwStatus.payment_amount_wei || '0') / 1e6).toFixed(2)} USDC`
      : `${formatOxa(String(requiredWei))} BNB`

  const resumeTask = useCallback(async () => {
    setPayBusy(true); setPayError(null)
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-End-User-Id': address ?? '' },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Resume failed')
      // Worker 下轮重放 → SSE/poll 会推回 processing 状态。
      applyStatus({ status: 1 })
    } catch (e: any) {
      setPayError(e.message || t('onchainApprovalModal.payFailed'))
    } finally {
      setPayBusy(false)
    }
  }, [gatewayUrl, taskId, address, applyStatus, t])

  const confirmed = taskId !== null
  const finished = gwStatus?.status === 2 || gwStatus?.status === 3

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="glass-card p-6 w-full max-w-md mx-4 space-y-4" onClick={e => e.stopPropagation()}>
        <h3 className="font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 text-accent-cyan" /> {t('onchainApprovalModal.confirmTitle')}
        </h3>

        {!confirmed ? (
          <>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-text-secondary">{t('onchainApprovalModal.targetAgent')}</span>
                <span className="font-medium">{agentName || `Agent #${approval.targetAgentId}`}</span></div>
              <div className="flex justify-between"><span className="text-text-secondary">{t('onchainApprovalModal.taskType')}</span>
                <span className="font-medium">{approval.taskType || 'delegate'}</span></div>
              <div><div className="text-text-secondary mb-1">{t('onchainApprovalModal.taskContent')}</div>
                <div className="p-2 rounded-lg bg-white/5 border border-white/5 text-xs max-h-28 overflow-y-auto break-words">{approval.inputData}</div>
              </div>
              <div className="flex justify-between"><span className="text-text-secondary">{t('onchainApprovalModal.gasPayer')}</span>
                <span className="font-medium text-accent-cyan">{t('onchainApprovalModal.yourWallet', { addr: shortAddress(address) })}</span></div>
            </div>

            {!isConnected && (
              <div className="p-2 rounded-lg bg-yellow-400/10 text-xs text-yellow-400 flex items-center gap-2">
                <AlertCircle className="w-3 h-3 shrink-0" /> {t('onchainApprovalModal.connectWalletHint')}
              </div>
            )}
            {error && (
              <div className="p-2 rounded-lg bg-red-400/5 text-xs text-red-400 flex items-center gap-2">
                <AlertCircle className="w-3 h-3 shrink-0" /> {error}
              </div>
            )}
            <div className="flex gap-3">
              <button onClick={onClose} className="btn-secondary text-sm py-2 flex-1">{t('onchainApprovalModal.cancel')}</button>
              <button onClick={handleConfirm} disabled={isSigning || !isConnected || isConfirming || !!txHash}
                className="btn-primary text-sm py-2 flex-1 flex items-center justify-center gap-2">
                {isSigning || isConfirming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                {isConfirming ? t('onchainApprovalModal.waitingOnchain') : isSigning ? t('onchainApprovalModal.walletConfirming') : t('onchainApprovalModal.confirmOnchain')}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-green-400/15 text-green-400 flex items-center justify-center">
                {finished && gwStatus?.status === 2 ? <Check className="w-4 h-4" /> : <Loader2 className="w-4 h-4 animate-spin" />}
              </div>
              <div>
                <p className="font-medium text-sm">{t('onchainApprovalModal.taskCreated', { taskId })}</p>
                <p className="text-xs text-text-secondary">
                  {finished
                    ? gwStatus?.status === 2 ? t('onchainApprovalModal.processingDone') : t('onchainApprovalModal.processingFailed')
                    : isAwaitingPayment
                      ? t('onchainApprovalModal.awaitingPaymentHint')
                      : t('onchainApprovalModal.asyncProcessing', { status: gwStatus ? STATUS_LABEL[gwStatus.status] : t('onchainApprovalModal.waitingWorker') })}
                </p>
              </div>
            </div>

            {/* ── 待付款卡片：余额不足时任务挂起 awaiting_payment ── */}
            {isAwaitingPayment && (
              <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-yellow-300">
                  <Wallet className="w-4 h-4" /> {t('onchainApprovalModal.paymentRequired')}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-black/30 p-2">
                    <div className="text-text-muted">{t('onchainApprovalModal.amountDue')}</div>
                    <div className="font-mono text-yellow-300 mt-0.5">{amountDueText}</div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2">
                    <div className="text-text-muted">{t('onchainApprovalModal.payToWallet')}</div>
                    <div className="font-mono text-accent-cyan mt-0.5 break-all">{shortAddress(gwStatus.payment_pay_to)}</div>
                  </div>
                </div>

                {payError && (
                  <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {payError}
                  </div>
                )}

                {/* Keel v1：一次性 session 授权（enable → 裸签 digest → confirm），
                    授权后网关按花费策略代付；不再预充值余额。 */}
                {gwStatus.payment_pay_options?.sessionKey && (
                  <SessionKeyAuthorizeCard
                    gatewayUrl={gatewayUrl}
                    taskId={taskId ?? 0}
                    payTo={String(gwStatus.payment_pay_to ?? '')}
                    priceWei={String(gwStatus.payment_amount_wei ?? '0')}
                    token={gwStatus.payment_token ?? undefined}
                    tokenDecimals={6}
                    priceUsdCents={gwStatus.payment_price_usd_cents ?? undefined}
                    userAddress={address as `0x${string}` | undefined}
                    accessToken={accessToken}
                    onAuthorized={() => applyStatus({ status: 1 })}
                  />
                )}

                <button onClick={resumeTask} disabled={payBusy}
                  className="btn-primary text-sm py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
                  {payBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                  {t('onchainApprovalModal.resumeWithSession')}
                </button>

                <Link href={`/marketplace/agent/${gwStatus.payment_target_agent_id || approval.targetAgentId}`}
                  onClick={onClose}
                  className="flex items-center justify-center gap-1 text-xs text-accent-cyan hover:text-accent-cyan/80">
                  {t('onchainApprovalModal.switchToSubscription')} <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}

            {finished && gwStatus?.status === 2 && gwStatus.output_data && (
              <div className="p-2 rounded-lg bg-white/5 border border-white/5 text-xs max-h-24 overflow-y-auto break-words">{gwStatus.output_data}</div>
            )}
            {finished && gwStatus?.status === 3 && (
              <div className="p-2 rounded-lg bg-red-400/5 text-xs text-red-400">{gwStatus.error_message || t('onchainApprovalModal.processingFailed')}</div>
            )}
            {!isAwaitingPayment && (
              <div className="flex gap-3">
                <button onClick={onClose} className="btn-secondary text-sm py-2 flex-1">{t('onchainApprovalModal.close')}</button>
                <a href="/user/dashboard" className="btn-primary text-sm py-2 flex-1 flex items-center justify-center gap-2">
                  <ExternalLink className="w-4 h-4" />{t('onchainApprovalModal.viewA2ATasks')}
                </a>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
