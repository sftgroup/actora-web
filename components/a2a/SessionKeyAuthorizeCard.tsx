// ---------------------------------------------------------------------------
// Actora — SessionKeyAuthorizeCard Component
// ---------------------------------------------------------------------------
// AItrader REQ-1/REQ-2：awaiting_payment 任务卡片里的「Session Key 自动扣费」入口。
// 端用户一次性授权 x402-pay Session Key（仅允许向 Actora payTo 转账、纯 value、
// 限额定次、可撤销）并一次性 fund sessionAddress，之后 Gateway 余额不足时自动代付，
// 无需手动预存。
//
// 流程（产品决策 D1/D2）：
//   1. 选预算 maxTotal（BNB 整数档位/自定义）→ maxPerTx 平台预置 "1"（引擎 R-1：
//      uint256 只接受整数，单笔按次 0.001 BNB 恒 < 1，作安全上限即可；累计限额
//      maxTotal 有效）。
//   2. 授权会话 + 充值复用 useSessionKeyAuthorization（keypair → nonce → EIP-712
//      签名 → Gateway 创建会话 → fund sessionAddress，gas 按单次任务价估算次数）。
//   3. POST /api/v1/a2a/tasks/:id/retry → worker 重放 → 余额不足走 session-key 分支
//      自动代签转账 payTo → verify 入账 → 原 refId 扣费放行。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, KeyRound, AlertCircle, ArrowRight } from 'lucide-react'
import { SESSION_KEY_VALID_DAYS, useSessionKeyAuthorization } from '@/hooks/useSessionKeyAuthorization'
import { SessionKeyBudgetPicker } from '@/components/a2a/SessionKeyBudgetPicker'
import { formatOxa } from '@/lib/format'

interface Props {
  gatewayUrl: string
  taskId: number
  payTo: string
  priceWei: string
  userAddress?: `0x${string}`
  onAuthorized: () => void
}

export function SessionKeyAuthorizeCard({ gatewayUrl, taskId, payTo, priceWei, userAddress, onAuthorized }: Props) {
  const { t } = useTranslation()
  const { info, status, busy, signing, step, error, walletClient, authorize, setStep, setError, setBusy } =
    useSessionKeyAuthorization({ gatewayUrl, userAddress, payTo, priceWei })

  const [budget, setBudget] = useState<number>(10)
  const [customBudget, setCustomBudget] = useState<string>('')
  const [sessionAddress, setSessionAddress] = useState<string | null>(null)
  // 仅在 create + fund + retry 全部成功后才视为完成（避免 sessionAddress 一赋值即误显成功）。
  const [done, setDone] = useState(false)

  const retryTask = useCallback(async (): Promise<boolean> => {
    setBusy(true); setError(null); setStep(t('sessionKeyAuthorizeCard.resuming'))
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-End-User-Id': userAddress ?? '' },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Retry failed')
      onAuthorized()
      return true
    } catch (e: any) {
      setError(e.message || t('sessionKeyAuthorizeCard.resumeFailed'))
      return false
    } finally {
      setBusy(false); setStep(null)
    }
  }, [gatewayUrl, taskId, userAddress, onAuthorized, setBusy, setError, setStep, t])

  const handleAuthorize = useCallback(async () => {
    const maxTotal = customBudget.trim() !== '' ? Math.max(1, Math.floor(Number(customBudget) || 0)) : budget
    const address = await authorize(maxTotal)
    if (!address) return
    setSessionAddress(address)
    setStep(t('sessionKeyAuthorizeCard.fundedResuming'))
    if (await retryTask()) setDone(true)
  }, [budget, customBudget, authorize, retryTask, setStep, t])

  // Hooks 全部调用后，再做能力开关的条件返回（不违反 Rules of Hooks）。
  if (!info?.enabled) return null

  return (
    <div className="rounded-lg border border-accent-cyan/20 bg-accent-cyan/5 p-2.5 space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-medium text-accent-cyan">
        <KeyRound className="w-3.5 h-3.5" /> {t('sessionKeyAuthorizeCard.autoPayTitle')}
      </div>

      {error && (
        <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {done && sessionAddress && (
        <div className="rounded-lg bg-green-400/10 text-xs text-green-400 p-2 break-all">
          {t('sessionKeyAuthorizeCard.authorizedAndFunded', { addr: sessionAddress.slice(0, 10) })}
        </div>
      )}

      {status?.authorized && status.sessionAddress ? (
        <div className="space-y-2">
          <div className="text-[11px] text-text-muted break-all">
            {t('sessionKeyAuthorizeCard.existingSession', { addr: status.sessionAddress.slice(0, 10) })}
            {' · '}{t('sessionKeyAuthorizeCard.used')}{' '}
            <span className="font-mono text-text-primary">{status.totalSpent ?? '0'}</span>
            {' / '}
            <span className="font-mono text-text-primary">{status.maxTotal} BNB</span>
          </div>
          <button onClick={retryTask} disabled={busy}
            className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
            {t('sessionKeyAuthorizeCard.resumeWithAuth')}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted flex-wrap">
            {t('sessionKeyAuthorizeCard.singleFee', { price: formatOxa(priceWei) })}
            {' · '}{t('sessionKeyAuthorizeCard.budgetHint')}
          </div>
          <SessionKeyBudgetPicker budget={budget} customBudget={customBudget} onBudget={setBudget} onCustom={setCustomBudget} />
          <button onClick={handleAuthorize} disabled={busy || signing || !walletClient || !userAddress}
            className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {(busy || signing) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            {busy || signing ? (step || t('sessionKeyAuthorizeCard.processing')) : t('sessionKeyAuthorizeCard.authorizeAndFund')}
          </button>
          <div className="text-[10px] text-text-muted leading-relaxed">
            {t('sessionKeyAuthorizeCard.authorizeHint', { days: SESSION_KEY_VALID_DAYS })}
          </div>
        </div>
      )}
    </div>
  )
}
