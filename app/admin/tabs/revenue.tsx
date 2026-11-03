// Revenue Tab (split from app/admin/page.tsx, R7)
'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, Loader2 } from 'lucide-react'
import { GATEWAY, fmtWei, fmtCents, fmtUnits, shortToken } from './shared'

export default function RevenueTab({ headers }: { headers: Record<string, string> }) {
  const { t } = useTranslation()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(() => {
    setLoading(true)
    globalThis.fetch(`${GATEWAY}/api/v1/admin/revenue`, { headers })
      .then(r => r.json()).then(setData).catch(() => { }).finally(() => setLoading(false))
  }, [headers])
  useEffect(() => { fetchData() }, [fetchData])
  if (loading) return <Loader2 className="w-6 h-6 animate-spin mx-auto text-text-muted" />

  const oc = data?.onChain || {}
  const fi = data?.fiat || {}
  const ch = data?.channel || {}
  const x4 = data?.x402 || {}
  const erc20 = oc.erc20 || []

  const cards = [
    {
      title: t('adminRevenue.onChainFees'), sub: t('adminRevenue.platformFeeBps', { value: oc.platformFeeBps ?? '—' }),
      rows: [
        [`BSC ${t('adminRevenue.nativeLabel')}`, fmtWei(oc.bsc?.nativeFeesWei)],
        [`Sepolia ${t('adminRevenue.testnetLabel')}`, fmtWei(oc.sepolia?.nativeFeesWei)],
        ...erc20.map((e: any) => [`${e.symbol} (${e.chain})`, fmtWei(e.feesWei)]),
      ],
    },
    {
      title: t('adminRevenue.fiat'), sub: t('adminRevenue.payoutsUnit', { count: fi.payouts ?? 0 }),
      rows: [
        [t('adminRevenue.collected'), fmtCents(fi.total_cents)],
        [t('adminRevenue.platformCut'), fmtCents(fi.platform_cut_cents)],
        [t('adminRevenue.pending'), fmtCents(fi.pending_cents)],
      ],
    },
    {
      title: t('adminRevenue.channelShare'), sub: t('adminRevenue.attributionsUnit', { count: ch.attributions ?? 0 }),
      rows: [
        [t('adminRevenue.attributedVolume'), fmtWei(ch.amount_paid_wei)],
        [t('adminRevenue.channelShareOwed'), fmtWei(ch.channel_share_wei)],
        [t('adminRevenue.settled'), fmtWei(ch.settled_share_wei)],
        // 分币种分账：ERC-20 金额按各自精度展示，不并入原生币合计
        ...(ch.by_token ?? []).filter((b: any) => b.token).map((b: any) => [
          `${shortToken(b.token)} ${t('adminRevenue.channelShareOwed')}`,
          fmtUnits(b.channelShare, b.decimals),
        ]),
      ],
    },
    {
      title: t('adminRevenue.x402Micro'), sub: t('adminRevenue.paymentsUnit', { count: x4.payments ?? 0 }),
      rows: [
        [t('adminRevenue.received'), fmtWei(x4.total_wei)],
      ],
    },
  ]

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        {cards.map(c => (
          <div key={c.title} className="glass-card p-5">
            <h3 className="font-semibold text-sm">{c.title}</h3>
            <div className="text-xs text-text-muted mb-3">{c.sub}</div>
            <div className="space-y-1.5">
              {c.rows.map(([k, v]) => (
                <div key={k} className="flex justify-between text-xs">
                  <span className="text-text-muted">{k}</span>
                  <span className="text-text-primary font-medium">{v}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <button onClick={fetchData} className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"><RefreshCw className="w-3 h-3" /> {t('adminRevenue.refresh')}</button>
      </div>
    </div>
  )
}
