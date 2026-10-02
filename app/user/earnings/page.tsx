// app/user/earnings/page.tsx — Publisher fiat earnings (pending / settled)
'use client'

import { useCallback, useEffect, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import { formatUnits } from 'viem'
import { AlertCircle, Coins, ExternalLink, RefreshCw, TrendingUp, Wallet } from 'lucide-react'
import { GATEWAY_URL } from '@/lib/gateway'
import { getExplorerTxUrl, NATIVE_SYMBOL } from '@/lib/contract-addresses'

interface PendingGroup {
  chain: string
  count: number
  grossCents: number
  platformCutCents: number
  netCents: number
  netWei: string | null
  symbol: string
  payable: boolean
}

interface Settlement {
  id: number
  chain: string
  amountWei: string
  amountCents: number
  currency: string
  payoutCount: number
  txHash: string
  note: string | null
  createdAt: string
}

interface Earnings {
  creator: string
  totals: { pendingNetCents: number; settledNetCents: number; pendingCount: number; settledCount: number }
  pending: PendingGroup[]
  settlements: Settlement[]
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`

export default function UserEarningsPage() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const [data, setData] = useState<Earnings | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchEarnings = useCallback(async () => {
    if (!address) return
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/fiat/earnings?creator=${address}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setData(await res.json() as Earnings)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setIsLoading(false)
    }
  }, [address])

  useEffect(() => { if (isConnected) fetchEarnings() }, [isConnected, fetchEarnings])

  if (!isConnected) {
    return (
      <AppLayout><div className="max-w-4xl mx-auto text-center py-20">
        <AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
        <h2 className="heading-md mb-3">{t('userDashboard.connectWallet')}</h2>
        <p className="body text-text-muted">{t('userDashboard.connectHint')}</p>
      </div></AppLayout>
    )
  }

  const totals = data?.totals

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto py-8 px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md flex items-center gap-2"><Coins className="w-6 h-6 text-accent-purple" /> {t('userEarnings.title')}</h1>
            <p className="body text-text-secondary mt-1">{t('userEarnings.subtitle')}</p>
          </div>
          <div className="flex gap-3">
            <button onClick={() => fetchEarnings()} disabled={isLoading} className="btn-secondary text-sm py-2">
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} /> {t('userEarnings.refresh')}
            </button>
            <Link href="/user/dashboard" className="btn-secondary text-sm py-2"><Wallet className="w-4 h-4" /> {t('userDashboard.title')}</Link>
          </div>
        </div>

        {error && (
          <div className="glass-card p-4 border border-red-400/20 text-sm text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {t('userEarnings.loadFailed', { error })}
          </div>
        )}

        {/* Totals */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card p-5">
            <div className="w-9 h-9 rounded-lg bg-yellow-400/10 flex items-center justify-center mb-3"><TrendingUp className="w-4.5 h-4.5 text-yellow-400" /></div>
            <div className="text-xs text-text-muted mb-1">{t('userEarnings.pendingNet')}</div>
            <div className="text-2xl font-bold">{usd(totals?.pendingNetCents ?? 0)}</div>
          </div>
          <div className="glass-card p-5">
            <div className="w-9 h-9 rounded-lg bg-green-400/10 flex items-center justify-center mb-3"><Coins className="w-4.5 h-4.5 text-green-400" /></div>
            <div className="text-xs text-text-muted mb-1">{t('userEarnings.settledNet')}</div>
            <div className="text-2xl font-bold">{usd(totals?.settledNetCents ?? 0)}</div>
          </div>
          <div className="glass-card p-5">
            <div className="w-9 h-9 rounded-lg bg-accent-cyan/10 flex items-center justify-center mb-3"><TrendingUp className="w-4.5 h-4.5 text-accent-cyan" /></div>
            <div className="text-xs text-text-muted mb-1">{t('userEarnings.pendingCount')}</div>
            <div className="text-2xl font-bold">{totals?.pendingCount ?? 0}</div>
          </div>
          <div className="glass-card p-5">
            <div className="w-9 h-9 rounded-lg bg-accent-purple/10 flex items-center justify-center mb-3"><Coins className="w-4.5 h-4.5 text-accent-purple" /></div>
            <div className="text-xs text-text-muted mb-1">{t('userEarnings.batches')}</div>
            <div className="text-2xl font-bold">{totals?.settledCount ?? 0}</div>
          </div>
        </div>

        {/* Pending by chain */}
        <div className="glass-card">
          <div className="p-6 border-b border-white/5">
            <h2 className="text-lg font-semibold">{t('userEarnings.byChain')}</h2>
          </div>
          <div className="p-6">
            {isLoading ? (
              <div className="text-center py-10"><RefreshCw className="w-7 h-7 text-text-muted animate-spin mx-auto" /></div>
            ) : !data || data.pending.length === 0 ? (
              <p className="text-center py-10 text-text-secondary">{t('userEarnings.noPending')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-text-muted text-xs">
                    <tr className="text-left">
                      <th className="py-2">{t('userEarnings.chain')}</th>
                      <th className="py-2">{t('userEarnings.count')}</th>
                      <th className="py-2">{t('userEarnings.gross')}</th>
                      <th className="py-2">{t('userEarnings.platformCut')}</th>
                      <th className="py-2">{t('userEarnings.net')}</th>
                      <th className="py-2">{t('userEarnings.native')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pending.map(g => (
                      <tr key={g.chain} className="border-t border-white/5">
                        <td className="py-3 font-medium uppercase">{g.chain || '-'}</td>
                        <td className="py-3">{g.count}</td>
                        <td className="py-3">{usd(g.grossCents)}</td>
                        <td className="py-3 text-text-muted">-{usd(g.platformCutCents)}</td>
                        <td className="py-3 font-semibold text-yellow-400">{usd(g.netCents)}</td>
                        <td className="py-3">
                          {g.netWei && g.symbol
                            ? `${formatUnits(BigInt(g.netWei), 18)} ${g.symbol}`
                            : <span className="text-text-muted text-xs">{t('userEarnings.priceUnset')}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Settlement history */}
        <div className="glass-card">
          <div className="p-6 border-b border-white/5">
            <h2 className="text-lg font-semibold">{t('userEarnings.settlements')}</h2>
          </div>
          <div className="p-6">
            {isLoading ? (
              <div className="text-center py-10"><RefreshCw className="w-7 h-7 text-text-muted animate-spin mx-auto" /></div>
            ) : !data || data.settlements.length === 0 ? (
              <p className="text-center py-10 text-text-secondary">{t('userEarnings.noSettlements')}</p>
            ) : (
              <div className="space-y-3">
                {data.settlements.map(s => (
                  <div key={s.id} className="p-4 rounded-xl bg-white/3 border border-white/5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-green-400">{usd(s.amountCents)}</span>
                        <span className="text-text-muted">·</span>
                        <span className="uppercase text-xs">{s.chain}</span>
                        <span className="text-text-muted text-xs">
                          {formatUnits(BigInt(s.amountWei), 18)} {NATIVE_SYMBOL[s.chain] ?? ''}
                        </span>
                      </div>
                      <div className="text-xs text-text-muted mt-1">
                        {new Date(s.createdAt).toLocaleString()} · {t('userEarnings.payouts', { count: s.payoutCount })}
                      </div>
                    </div>
                    <a href={getExplorerTxUrl(s.chain, s.txHash)} target="_blank" rel="noreferrer"
                      className="text-xs text-accent-cyan hover:underline flex items-center gap-1 flex-shrink-0">
                      {s.txHash.slice(0, 10)}…{s.txHash.slice(-6)} <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
