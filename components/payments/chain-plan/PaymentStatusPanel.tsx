// components/payments/chain-plan/PaymentStatusPanel.tsx — 支付动作、状态提示与手动核销
'use client'

import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Link2, Loader2, Wallet } from 'lucide-react'
import type { ChainPlanOrder } from './types'

export interface PaymentStatusPanelProps {
  order: ChainPlanOrder | null
  isConnected: boolean
  paid: boolean
  depositFlow: boolean
  error: string | null
  busy: boolean
  canPay: boolean
  resuming: boolean
  createOrder: () => void
  canCreate: boolean
  depositExpired: boolean
  payWithWallet: () => void
  payLabel: string
  txHash: string
  setTxHash: (hash: string) => void
  confirmManual: () => void
  canConfirm: boolean
  claimUrl: string | null
}

export function PaymentStatusPanel({
  order,
  isConnected,
  paid,
  depositFlow,
  error,
  busy,
  canPay,
  resuming,
  createOrder,
  canCreate,
  depositExpired,
  payWithWallet,
  payLabel,
  txHash,
  setTxHash,
  confirmManual,
  canConfirm,
  claimUrl,
}: PaymentStatusPanelProps) {
  const { t } = useTranslation()

  /** 手动兜底：自动到账迟迟未命中时，用户可粘贴 txHash 直接核销。 */
  const manualForm = order ? (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor="chain-plan-tx">{t('mcpPay.txHash')}</label>
      <input
        id="chain-plan-tx"
        value={txHash}
        onChange={(e) => setTxHash(e.target.value)}
        placeholder={t('mcpPay.txPlaceholder')}
        className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-cyan/40"
        spellCheck={false}
      />
      <button
        onClick={confirmManual}
        disabled={!canConfirm || paid}
        className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
        {busy ? t('mcpPay.confirming') : t('mcpPay.confirm')}
      </button>
    </div>
  ) : null

  return (
    <>
      {error && (
        <p className="text-sm text-red-400 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {isConnected ? (
        <button
          onClick={payWithWallet}
          disabled={!canPay || paid}
          className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
          {payLabel}
        </button>
      ) : !order && resuming ? (
        <p className="text-xs text-text-muted flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('mcpPay.resumingOrder')}
        </p>
      ) : !order ? (
        <button
          onClick={createOrder}
          disabled={!canCreate}
          className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
          {busy ? t('mcpPay.creatingOrder') : t('mcpPay.createOrder')}
        </button>
      ) : depositFlow ? (
        <div className="space-y-3">
          {paid ? null : depositExpired ? (
            <div className="space-y-2">
              <p className="text-xs text-amber-400 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('mcpPay.depositExpired')}
              </p>
              <button
                onClick={createOrder}
                disabled={!canCreate}
                className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
                {busy ? t('mcpPay.creatingOrder') : t('mcpPay.createOrder')}
              </button>
            </div>
          ) : (
            <p className="text-xs text-text-muted flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('mcpPay.waitingDeposit')}
            </p>
          )}
          {!paid && (
            <details className="text-xs text-text-muted">
              <summary className="cursor-pointer select-none hover:text-text-secondary">{t('mcpPay.manualConfirm')}</summary>
              <div className="mt-2">{manualForm}</div>
            </details>
          )}
        </div>
      ) : (
        manualForm
      )}

      {paid && (
        <div className="p-3 rounded-xl bg-accent-cyan/5 border border-accent-cyan/20 space-y-2">
          <p className="text-sm text-accent-cyan flex items-center gap-2">
            <Check className="w-4 h-4" /> {t('mcpPay.chainSuccess')}
          </p>
          {claimUrl && (
            <a href={claimUrl} className="btn-primary w-full py-2 flex items-center justify-center gap-2 text-sm">
              {t('mcpPay.claimKey')}
            </a>
          )}
        </div>
      )}

      {!paid && isConnected && !error && !order && (
        <p className="text-xs text-text-muted">{t('mcpPay.hint')}</p>
      )}
    </>
  )
}
