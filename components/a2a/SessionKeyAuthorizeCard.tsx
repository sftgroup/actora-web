// ---------------------------------------------------------------------------
// Actora — SessionKeyAuthorizeCard Component
// ---------------------------------------------------------------------------
// AItrader REQ-1/REQ-2：awaiting_payment 任务卡片里的「按次 session 授权」入口。
// Keel v1（2026-10-23）：不再预充值 sessionAddress —— 用户对网关返回的 userOp
// digest 裸签一次，网关装上 session validator + policy hook，之后按花费策略代付。
//
// 流程：
//   1. 选预算（原生币整数档位/自定义）→ 映射为花费策略的周期上限，收款人白名单 = payTo。
//   2. useSessionKeyAuthorization：enable（返回 digest）→ 钱包裸签 → confirm 上链。
//   3. POST /api/v1/a2a/tasks/:id/retry → worker 重放 → 网关用 session key 代付
//      （同一 refId 幂等）→ 任务继续。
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
  /** 单次按次价（代币最小单位；082 起为 USDC 6 位）。 */
  priceWei: string
  /** 402 指定的结算代币（ERC-20 合约地址，082：USDC）。 */
  token?: string
  tokenDecimals?: number
  /** 权威单价（美元美分），优先用于展示。 */
  priceUsdCents?: number
  userAddress?: `0x${string}`
  /** 网关 JWT —— spend-policy/session 端点需要鉴权。 */
  accessToken?: string | null
  onAuthorized: () => void
}

export function SessionKeyAuthorizeCard({
  gatewayUrl,
  taskId,
  payTo,
  priceWei,
  token,
  tokenDecimals,
  priceUsdCents,
  userAddress,
  accessToken,
  onAuthorized,
}: Props) {
  const { t } = useTranslation()
  const { info, status, busy, signing, step, error, walletClient, authorize, setStep, setError, setBusy } =
    useSessionKeyAuthorization({ gatewayUrl, userAddress, accessToken, payTo, priceWei, token, tokenDecimals })

  const [budget, setBudget] = useState<number>(10)
  const [customBudget, setCustomBudget] = useState<string>('')
  const [sessionAddress, setSessionAddress] = useState<string | null>(null)
  // 已授权但缺 USDC tokenCap 时，允许展开预算选择器重新授权（082）。
  const [showPicker, setShowPicker] = useState(false)
  // 仅在 create + fund + retry 全部成功后才视为完成（避免 sessionAddress 一赋值即误显成功）。
  const [done, setDone] = useState(false)

  // 082：USDC 为 6 位精度，不能走 formatOxa（按 18 位换算）；有美元单价时直接用。
  const tokenUnit = 10 ** (Number.isInteger(tokenDecimals) ? (tokenDecimals as number) : 6)
  const feeText = typeof priceUsdCents === 'number' && priceUsdCents > 0
    ? `$${(priceUsdCents / 100).toFixed(2)} USDC`
    : token
      ? `${(Number(priceWei || '0') / tokenUnit).toFixed(2)} USDC`
      : `${formatOxa(priceWei)} BNB`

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

      {status?.authorized && (status.accountAddress || status.sessionSigner) ? (
        <div className="space-y-2">
          <div className="text-[11px] text-text-muted break-all">
            {t('sessionKeyAuthorizeCard.existingSession', { addr: (status.accountAddress || status.sessionSigner || '').slice(0, 10) })}
            {status.validUntil ? (
              <> {' · '}{t('sessionKeyAuthorizeCard.validUntil', { date: new Date(status.validUntil * 1000).toLocaleDateString() })}</>
            ) : null}
          </div>
          <button onClick={retryTask} disabled={busy}
            className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
            {t('sessionKeyAuthorizeCard.resumeWithAuth')}
          </button>
          {/* 082：旧 session 只授权过原生币 → 缺 USDC tokenCap，需重新授权。 */}
          {token && !showPicker && (
            <button onClick={() => setShowPicker(true)} className="text-[11px] text-accent-cyan hover:underline w-full">
              {t('sessionKeyAuthorizeCard.addTokenBudget')}
            </button>
          )}
          {token && showPicker && (
            <div className="space-y-2 pt-1">
              <SessionKeyBudgetPicker budget={budget} customBudget={customBudget} onBudget={setBudget} onCustom={setCustomBudget} />
              <button onClick={handleAuthorize} disabled={busy || signing || !walletClient || !userAddress}
                className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
                {(busy || signing) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                {busy || signing ? (step || t('sessionKeyAuthorizeCard.processing')) : t('sessionKeyAuthorizeCard.authorizeAndFund')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted flex-wrap">
            {t('sessionKeyAuthorizeCard.singleFee', { price: feeText })}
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
