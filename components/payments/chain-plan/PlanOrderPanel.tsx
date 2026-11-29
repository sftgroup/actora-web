// components/payments/chain-plan/PlanOrderPanel.tsx — 链 / 资产选择与订单收款信息
'use client'

import { useTranslation } from 'react-i18next'
import { QRCodeSVG } from 'qrcode.react'
import { AlertTriangle, Check, Copy } from 'lucide-react'
import { CHAINS as CHAIN_META, PUBLIC_CHAINS } from '@/lib/chains'
import type { ChainAsset, ChainPlanOrder, SettlementChainKey } from './types'

/** 倒计时展示：`h:mm:ss` 或 `m:ss`。 */
function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

export interface PlanOrderPanelProps {
  chain: SettlementChainKey
  setChain: (chain: SettlementChainKey) => void
  assets: ChainAsset[]
  symbol: string
  onAssetChange: (symbol: string) => void
  order: ChainPlanOrder | null
  isConnected: boolean
  qrValue: string
  paid: boolean
  payTo: string
  amountDisplay: string
  paidTx: string | null
  depositFlow: boolean
  remainingMs: number
  copied: 'payTo' | 'amount' | null
  copy: (key: 'payTo' | 'amount', value: string) => void
}

export function PlanOrderPanel({
  chain,
  setChain,
  assets,
  symbol,
  onAssetChange,
  order,
  isConnected,
  qrValue,
  paid,
  payTo,
  amountDisplay,
  paidTx,
  depositFlow,
  remainingMs,
  copied,
  copy,
}: PlanOrderPanelProps) {
  const { t } = useTranslation()

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="chain-plan-chain">{t('mcpPay.chainLabel')}</label>
          <select
            id="chain-plan-chain"
            value={chain}
            onChange={(e) => setChain(e.target.value as SettlementChainKey)}
            className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
          >
            {PUBLIC_CHAINS.map((c) => (
              <option key={c} value={c} className="bg-bg">{CHAIN_META[c].shortLabel}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="chain-plan-asset">{t('mcpPay.assetLabel')}</label>
          <select
            id="chain-plan-asset"
            value={symbol}
            onChange={(e) => onAssetChange(e.target.value)}
            className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
          >
            {assets.length === 0 ? (
              <option value="" className="bg-bg">—</option>
            ) : assets.map((a) => (
              <option key={a.symbol} value={a.symbol} className="bg-bg">{a.symbol}</option>
            ))}
          </select>
        </div>
      </div>

      {assets.length === 0 && (
        <p className="text-xs text-text-muted">{t('mcpPay.assetUnavailable')}</p>
      )}

      <p className="text-xs text-amber-400 flex items-start gap-2">
        <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        {t('mcpPay.noRefund')}
      </p>

      {order && (
        <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
          {/* 未连接钱包：扫码即可转账，金额已编码进 EIP-681（已付款不再展示，避免重复转账） */}
          {!isConnected && qrValue && !paid && (
            <div className="flex flex-col items-center gap-2 py-1">
              <div className="bg-white p-2 rounded-lg">
                <QRCodeSVG value={qrValue} size={160} />
              </div>
              <span className="text-[11px] text-text-muted">{t('mcpPay.scanToPay')}</span>
            </div>
          )}
          <div>
            <div className="text-[11px] uppercase tracking-wide text-text-muted">{t('mcpPay.payTo')}</div>
            <div className="flex items-center gap-2">
              <code className="text-xs break-all text-text-secondary">{payTo}</code>
              <button type="button" onClick={() => copy('payTo', payTo)} className="text-text-muted hover:text-accent-cyan shrink-0">
                {copied === 'payTo' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-text-muted">{t('mcpPay.amount')}</div>
            <div className="flex items-center gap-2">
              <code className="text-sm text-accent-cyan">{amountDisplay}</code>
              <button type="button" onClick={() => copy('amount', order.asset.amount)} className="text-text-muted hover:text-accent-cyan shrink-0">
                {copied === 'amount' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          {paidTx && (
            <div>
              <div className="text-[11px] uppercase tracking-wide text-text-muted">{t('mcpPay.paidTx')}</div>
              <code className="text-[11px] break-all text-text-secondary">{paidTx}</code>
            </div>
          )}
          <div className="text-[11px] text-text-muted">
            {depositFlow
              ? `${t('mcpPay.depositCountdown', { time: formatRemaining(remainingMs) })} · ${t('mcpPay.autoCreditHint')}`
              : t('mcpPay.expires', { time: new Date(order.expiresAt).toLocaleString() })}
          </div>
        </div>
      )}
    </>
  )
}
