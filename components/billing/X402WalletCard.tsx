// ---------------------------------------------------------------------------
// Actora — X402WalletCard (R19.2 / v2 2026-10-23)
// ---------------------------------------------------------------------------
// Pay-per-request panel for the B-end console. 预充值账本与 /x402/balance 已下线，
// 按次调用由调用方直接转账给开发者 payout_address（平台不经手资金）。本卡只展示
// 单价、收款钱包与当前链，不再展示/撤销任何 session 授权（AA 已于 2026-11-08 下线）。
//
// 2026-11-15：数据源从平台级 `/x402/info` 改为租户级 `/tenant/x402/payee`。
// 平台不再代收，展示平台钱包（0x1663…）会让开发者误以为款进平台。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gatewayFetchAuthed } from '@/lib/gateway'
import { shortAddress } from '@/lib/format'
import { Wallet, Zap } from 'lucide-react'

interface TenantPayeeInfo {
  payee: { payTo: string | null; listingStatus: string | null }
  ready: boolean
  network: string
  /** 租户名下 Base 按次 Agent 的最低目录价（USDC 6 位）；'0' = 未标价。 */
  priceWei?: string
}

/** USDC 6 位最小单位 → 人类可读（去掉末尾多余的 0）。 */
function formatUsdc(wei: string | undefined): string {
  const n = Number(wei ?? 0) / 1e6
  if (!Number.isFinite(n) || n <= 0) return ''
  return n.toFixed(6).replace(/\.?0+$/, '')
}

export function X402WalletCard({ accessToken }: { accessToken: string | null }) {
  const { t } = useTranslation()
  const [info, setInfo] = useState<TenantPayeeInfo | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    if (!accessToken) {
      setInfo(null)
      setIsLoading(false)
      return
    }
    let cancelled = false
    gatewayFetchAuthed('/api/v1/tenant/x402/payee', { token: accessToken })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setInfo(d)
      })
      .catch(() => {
        if (!cancelled) setInfo(null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken])

  const ready = Boolean(info?.ready && info?.payee?.payTo)
  const price = formatUsdc(info?.priceWei)
  const payTo = info?.payee?.payTo || ''

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Wallet className="w-4 h-4 text-accent-cyan" /> {t('billing.x402WalletTitle')}
        </h3>
        <span className={`text-[11px] px-2 py-0.5 rounded-full border ${ready ? 'bg-green-500/10 text-green-400 border-green-500/20' : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'}`}>
          {ready ? t('billing.enabled') : t('billing.disabled')}
        </span>
      </div>

      {isLoading ? (
        <p className="text-sm text-text-muted">…</p>
      ) : !ready ? (
        <p className="text-sm text-text-muted">{t('billing.x402WalletNotReady')}</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.perRequest')}</div>
              <div className="font-mono text-lg text-text-primary mt-1">
                {price || t('billing.x402WalletUnpriced')}
              </div>
              {price && <div className="text-[11px] text-text-muted mt-0.5">{t('billing.usdcToken')}</div>}
            </div>
            <div className="rounded-xl bg-white/5 p-4">
              <div className="text-[11px] text-text-muted uppercase tracking-wider">{t('billing.payToWallet')}</div>
              <div className="font-mono text-sm text-accent-cyan mt-1 break-all">{shortAddress(payTo)}</div>
            </div>
          </div>

          <div className="flex items-center gap-1 text-xs text-text-muted">
            <Zap className="w-3 h-3 text-accent-cyan" />
            {t('billing.x402DirectHint')}
          </div>
        </div>
      )}
    </div>
  )
}
