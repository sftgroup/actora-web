// ---------------------------------------------------------------------------
// Actora — X402PayeeCard (P4 2026-11-11)
// ---------------------------------------------------------------------------
// 开发者把自己的 EVM 收款地址登记成 Keel approved listing：
//   填地址 → 直接登记（免签名，不发起交易）→ 资金直达。
// 未登记时 x402 不可用（付费调用 409），平台不代收。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount } from 'wagmi'
import { CheckCircle2, Loader2, Wallet } from 'lucide-react'
import { useX402Payee } from '@/hooks/useX402Payee'

const ERROR_KEYS: Record<string, string> = {
  INVALID_PAYEE_ADDRESS: 'billing.x402PayeeErrAddress',
  INVALID_SIGNATURE: 'billing.x402PayeeErrSignature',
  CHALLENGE_MISMATCH: 'billing.x402PayeeErrExpired',
  INVALID_CHALLENGE: 'billing.x402PayeeErrExpired',
  ALREADY_LISTED: 'billing.x402PayeeErrListed',
  KEEL_NOT_CONFIGURED: 'billing.x402PayeeErrUnavailable',
  KEEL_UNAVAILABLE: 'billing.x402PayeeErrUnavailable',
  UNAUTHORIZED: 'billing.x402PayeeErrUnauthorized',
  NETWORK: 'billing.x402PayeeErrNetwork',
  RATE_LIMITED: 'billing.x402PayeeErrRateLimited',
}

export function X402PayeeCard({ accessToken }: { accessToken: string }) {
  const { t } = useTranslation()
  const { address } = useAccount()
  const { data, isLoading, isBusy, error, errorMessage, register, clear } = useX402Payee(accessToken)

  const [input, setInput] = useState('')
  const [clearConfirm, setClearConfirm] = useState(false)

  useEffect(() => {
    setInput(data?.payee.payTo ?? address ?? '')
    setClearConfirm(false)
  }, [data?.payee.payTo, address])

  const status = data?.payee.listingStatus ?? null
  const badge = data?.ready
    ? { key: 'billing.x402PayeeBadgeApproved', cls: 'bg-green-400/10 text-green-400 border-green-400/20' }
    : data?.payee.payTo
      ? { key: 'billing.x402PayeeBadgePending', cls: 'bg-yellow-400/10 text-yellow-400 border-yellow-400/20' }
      : { key: 'billing.x402PayeeBadgeUnconfigured', cls: 'bg-white/5 text-text-muted border-white/10' }

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Wallet className="w-4 h-4 text-accent-cyan" /> {t('billing.x402PayeeTitle')}
        </h3>
        <span className={`text-[11px] px-2 py-0.5 rounded-full border ${badge.cls}`}>
          {t(badge.key)}
        </span>
      </div>

      {isLoading ? (
        <Loader2 className="w-5 h-5 animate-spin mx-auto text-text-muted" />
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-white/5 p-3 space-y-1">
            <div className="text-[11px] text-text-muted uppercase tracking-wider">
              {t('billing.x402PayeeCurrent')}
            </div>
            <div className="font-mono text-xs break-all text-text-primary">
              {data?.payee.payTo ?? t('billing.x402PayeeUnconfigured')}
            </div>
            <div className="text-[11px] text-text-muted">
              {data?.ready
                ? t('billing.x402PayeeHintDirect')
                : data?.payee.payTo
                  ? t('billing.x402PayeeHintPending', { status: status ?? 'pending' })
                  : t('billing.x402PayeeHintPlatform')}
            </div>
          </div>

          {data?.ready && (
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <div className="rounded-xl bg-white/5 p-3">
                <div className="text-text-muted uppercase tracking-wider">{t('billing.x402PayeeNetwork')}</div>
                <div className="font-mono text-text-primary mt-0.5">{data.network}</div>
              </div>
              <div className="rounded-xl bg-white/5 p-3">
                <div className="text-text-muted uppercase tracking-wider">{t('billing.x402PayeeListing')}</div>
                <div className="font-mono text-text-primary mt-0.5">
                  {data.payee.listingId ? `${data.payee.listingId.slice(0, 10)}…` : '—'}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-xs text-text-muted">{t('billing.x402PayeeAddress')}</label>
            <input
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setClearConfirm(false)
              }}
              placeholder="0x…"
              className="input w-full font-mono text-xs"
            />
            <p className="text-xs text-text-muted">{t('billing.x402PayeeHint')}</p>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
            <button
              onClick={() => void register(input.trim())}
              disabled={isBusy || !input.trim()}
              className="btn-primary text-sm py-2"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
              {isBusy ? t('billing.x402PayeeSaving') : t('billing.x402PayeeRegister')}
            </button>
            {data?.payee.payTo && (
              <button
                onClick={() => {
                  if (!clearConfirm) {
                    setClearConfirm(true)
                    return
                  }
                  setClearConfirm(false)
                  void clear()
                }}
                disabled={isBusy}
                className={`btn-secondary text-sm py-2 ${clearConfirm ? 'text-red-400' : ''}`}
              >
                {clearConfirm ? t('billing.x402PayeeClearConfirm') : t('billing.x402PayeeClear')}
              </button>
            )}
          </div>

          {clearConfirm && <p className="text-xs text-yellow-400">{t('billing.x402PayeeClearWarning')}</p>}
          {error && (
            <p className="text-xs text-red-400">
              {t(ERROR_KEYS[error] ?? 'billing.x402PayeeErrGeneric')}
              {errorMessage ? ` (${errorMessage})` : ''}
            </p>
          )}
          {data?.ready && (
            <p className="text-xs text-green-400 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5" /> {t('billing.x402PayeeReady')}
            </p>
          )}
          {data?.ready && <p className="text-[11px] text-text-muted">{t('billing.x402PayeePriceHint')}</p>}
        </div>
      )}
    </div>
  )
}
