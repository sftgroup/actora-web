// ---------------------------------------------------------------------------
// Actora — X402WalletCard (R19.2 / v2 2026-10-23)
// ---------------------------------------------------------------------------
// Pay-per-request panel for the B-end console. 预充值账本（x402_balances）与
// `/x402/balance` 已随 x402 v2 下线：资金留在用户智能账户，按次调用由 Keel v1
// session 授权约束。本卡只展示单价、收款钱包与当前链的授权状态，并提供撤销入口；
// 授权在按次任务卡（SessionKeyAuthorizeCard）中完成。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import type { WalletClient } from 'viem'
import { AlertTriangle, Check, Loader2, KeyRound, Wallet, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { GATEWAY_URL } from '@/lib/gateway'
import { formatOxa, shortAddress } from '@/lib/format'
import { useSessionKeyAuthorization } from '@/hooks/useSessionKeyAuthorization'

interface X402Info {
  enabled: boolean
  priceWei: string
  payTo: string
  network: string
  chain: string
}

export function X402WalletCard({ address, accessToken, walletClient }: {
  address: string
  accessToken?: string | null
  walletClient?: WalletClient
}) {
  const { t } = useTranslation()
  const [info, setInfo] = useState<X402Info | null>(null)
  const [revoked, setRevoked] = useState(false)

  const { info: capability, status, busy, error, revoke } = useSessionKeyAuthorization({
    gatewayUrl: GATEWAY_URL,
    userAddress: address,
    accessToken,
  })

  useEffect(() => {
    fetch(`${GATEWAY_URL}/api/v1/x402/info`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setInfo(d))
      .catch(() => setInfo(null))
  }, [])

  const handleRevoke = async () => {
    setRevoked(false)
    if (await revoke()) setRevoked(true)
  }

  const priceToken = info ? formatOxa(info.priceWei) : '0'
  const payTo = info?.payTo || capability?.payTo || ''

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Wallet className="w-4 h-4 text-accent-cyan" /> {t('billing.x402WalletTitle')}
        </h3>
        <span className={`text-[11px] px-2 py-0.5 rounded-full border ${info?.enabled ? 'bg-green-500/10 text-green-400 border-green-500/20' : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'}`}>
          {info?.enabled ? t('billing.enabled') : t('billing.disabled')}
        </span>
      </div>

      {!info?.enabled ? (
        <p className="text-sm text-text-muted">{t('billing.x402RailDisabled')}</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.perRequest')}</div>
              <div className="font-mono text-lg text-text-primary mt-1">{priceToken}</div>
              <div className="text-[11px] text-text-muted mt-0.5">{t('billing.nativeToken')}</div>
            </div>
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.payToWallet')}</div>
              <div className="font-mono text-sm text-accent-cyan mt-1 break-all">{shortAddress(payTo)}</div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-xs text-text-muted">
            <Zap className="w-3 h-3 text-accent-cyan" />
            {t('billing.sessionPayHint')}
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 flex items-start gap-2 text-xs text-red-400">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
            <div className="text-[11px] text-text-muted uppercase tracking-wider flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" /> {t('billing.sessionStatus')}
            </div>
            {status?.authorized ? (
              <>
                <div className="text-xs text-green-400 font-mono break-all">
                  {t('billing.sessionAuthorized', { addr: shortAddress(status.accountAddress || status.sessionSigner || '') })}
                </div>
                {status.validUntil ? (
                  <div className="text-[11px] text-text-muted">
                    {t('billing.sessionValidUntil', { date: new Date(status.validUntil * 1000).toLocaleDateString() })}
                  </div>
                ) : null}
                <button
                  onClick={handleRevoke}
                  disabled={busy || !walletClient}
                  className="btn-secondary text-xs py-2 px-3 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  {t('billing.revokeSession')}
                </button>
              </>
            ) : (
              <div className="text-xs text-text-muted">{t('billing.sessionNotAuthorized')}</div>
            )}
            {revoked && (
              <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-2 text-xs text-green-400 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> {t('billing.sessionRevoked')}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
