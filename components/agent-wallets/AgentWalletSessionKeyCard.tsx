// ---------------------------------------------------------------------------
// Actora — AgentWalletSessionKeyCard（C-4 用户侧 Session Key 免确认授权）
// ---------------------------------------------------------------------------
// 与 A2A 任务卡的 SessionKeyAuthorizeCard 同源流程（AItrader REQ-1/REQ-2），但
// 不绑定具体任务：用户为「Agent 支付钱包」做一次通用授权（仅允许向 Actora payTo
// 转账、纯 value、限额 maxPerTx=1/maxTotal 自选、有效期 30 天）并一次性 fund
// sessionAddress。之后任意委派余额不足时，Gateway 自动经 session-key 引擎代签
// 转账 payTo → 入账 → 扣费放行，无需再手动预存。
//
// 授权流程复用 useSessionKeyAuthorization（payTo 取自 /session-key/info 返回，
// gas 储备按固定 10 次估算）。
//
// 定位：纯 Agent 支付管理 —— 授权对象是「自动代付能力」，不含任何链上资产管理 UI。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, KeyRound, AlertCircle, ShieldCheck, Zap, Wallet, Trash2 } from 'lucide-react'
import { SESSION_KEY_VALID_DAYS, revokeSessionKey, useSessionKeyAuthorization } from '@/hooks/useSessionKeyAuthorization'
import { SessionKeyBudgetPicker } from '@/components/a2a/SessionKeyBudgetPicker'
import { GATEWAY_URL } from '@/lib/gateway'

export function AgentWalletSessionKeyCard({ userAddress, accessToken, onChanged }: {
  userAddress?: `0x${string}`
  accessToken?: string | null
  onChanged?: () => void
}) {
  const { t } = useTranslation()
  const { info, status, busy, signing, step, error, walletClient, authorize } =
    useSessionKeyAuthorization({ gatewayUrl: GATEWAY_URL, userAddress, accessToken })

  const [budget, setBudget] = useState<number>(10)
  const [customBudget, setCustomBudget] = useState<string>('')
  const [done, setDone] = useState(false)
  // 「撤销并提取」状态：revokeMsg 用于展示撤销结果 / 失败。
  const [revoking, setRevoking] = useState(false)
  const [revokeMsg, setRevokeMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const handleAuthorize = async () => {
    const maxTotal = customBudget.trim() !== '' ? Math.max(1, Math.floor(Number(customBudget) || 0)) : budget
    const address = await authorize(maxTotal)
    if (!address) return
    setDone(true)
    onChanged?.()
  }

  // 撤销并提取余额。infraX 未交付退回（balanceReturnEnabled=false）时网关返回 409，
  // central 逻辑在按钮级已禁用，此处兜底。
  const handleRevoke = async () => {
    if (!userAddress) return
    if (!window.confirm(t('agentWalletSessionKeyCard.revokeConfirm'))) return
    setRevoking(true)
    setRevokeMsg(null)
    try {
      const result = await revokeSessionKey(GATEWAY_URL, userAddress)
      if (!result || !result.revoked) {
        setRevokeMsg({ ok: false, text: t('agentWalletSessionKeyCard.revokeFailed') })
        return
      }
      const amount = result.refundAmount
        ? (BigInt(result.refundAmount) / (BigInt(10) ** BigInt(18))).toString()
        : undefined
      setRevokeMsg({
        ok: true,
        text: amount ? t('agentWalletSessionKeyCard.revokeSuccess', { amount }) : t('agentWalletSessionKeyCard.revokeSuccessNoRefund'),
      })
      onChanged?.()
    } catch {
      setRevokeMsg({ ok: false, text: t('agentWalletSessionKeyCard.revokeFailed') })
    } finally {
      setRevoking(false)
    }
  }

  if (!info?.enabled) return null
  if (!info.payTo) return null

  const alreadyAuthorized = Boolean(status?.authorized && status.sessionAddress)

  return (
    <div className="rounded-xl border border-accent-cyan/20 bg-accent-cyan/5 p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-accent-cyan">
        <KeyRound className="w-4 h-4" /> {t('agentWalletSessionKeyCard.title')}
      </div>
      <p className="text-xs text-text-muted leading-relaxed">
        {t('agentWalletSessionKeyCard.desc', { days: SESSION_KEY_VALID_DAYS })}
      </p>

      {error && (
        <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {done && (
        <div className="rounded-lg bg-green-400/10 text-xs text-green-400 p-2 flex items-start gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {t('agentWalletSessionKeyCard.authorized')}
        </div>
      )}

      {alreadyAuthorized ? (
        <div className="space-y-2">
          <div className="text-[11px] text-text-muted break-all">
            {t('agentWalletSessionKeyCard.existingSession', { addr: status!.sessionAddress!.slice(0, 10) })}
            {' · '}{t('agentWalletSessionKeyCard.used')}{' '}
            <span className="font-mono text-text-primary">{status!.totalSpent ?? '0'}</span>
            {' / '}
            <span className="font-mono text-text-primary">{status!.maxTotal} OXA</span>
          </div>
          <div className="text-[10px] text-text-muted">{t('agentWalletSessionKeyCard.alreadyAutoHint')}</div>
          {revokeMsg && (
            <div className={`rounded-lg text-xs p-2 flex items-start gap-1.5 ${revokeMsg.ok ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'}`}>
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {revokeMsg.text}
            </div>
          )}
          <button onClick={handleRevoke} disabled={revoking || !userAddress || !info?.balanceReturnEnabled}
            title={!info?.balanceReturnEnabled ? t('agentWalletSessionKeyCard.revokeDisabledHint') : undefined}
            className="rounded-lg border border-red-400/30 text-red-400 text-xs font-medium py-2 w-full flex items-center justify-center gap-1.5 transition-all hover:bg-red-400/10 disabled:opacity-50 disabled:hover:bg-transparent disabled:cursor-not-allowed">
            {revoking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {revoking ? t('agentWalletSessionKeyCard.revokeProcessing') : t('agentWalletSessionKeyCard.revokeAndWithdraw')}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted flex-wrap">
            <span className="flex items-center gap-1.5">
              <Zap className="w-3 h-3 text-accent-cyan" /> {t('agentWalletSessionKeyCard.budgetHint')}
            </span>
            <span className="font-mono text-accent-cyan">
              {String(customBudget.trim() !== '' ? Math.max(1, Math.floor(Number(customBudget) || 0)) : budget)} OXA
            </span>
          </div>
          <SessionKeyBudgetPicker budget={budget} customBudget={customBudget} onBudget={setBudget} onCustom={setCustomBudget} />
          <button onClick={handleAuthorize} disabled={busy || signing || !walletClient || !userAddress}
            className="rounded-xl bg-gradient-to-r from-accent-cyan to-accent-purple text-white text-sm font-semibold py-2.5 w-full flex items-center justify-center gap-2 transition-all hover:opacity-90 hover:shadow-lg hover:shadow-accent-purple/20 active:scale-[0.98] disabled:opacity-50 disabled:hover:opacity-50 disabled:hover:shadow-none disabled:active:scale-100">
            {(busy || signing) ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            {busy || signing ? (step || t('agentWalletSessionKeyCard.processing')) : t('agentWalletSessionKeyCard.authorizeAndFund')}
          </button>
          <div className="text-[10px] text-text-muted leading-relaxed flex items-start gap-1">
            <Wallet className="w-3 h-3 shrink-0 mt-0.5 text-accent-cyan" />
            <span>{t('agentWalletSessionKeyCard.signHint')}</span>
          </div>
        </div>
      )}
    </div>
  )
}
