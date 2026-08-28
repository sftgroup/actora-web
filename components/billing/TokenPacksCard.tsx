// components/billing/TokenPacksCard.tsx — 超额 token 包卡片（AGENTX_CHARGING_PLAN §7.1）
// 套餐配额耗尽后的弹性用量：展示活跃余额 + 三档规格购买 + 已购列表。
'use client'

import { useState } from 'react'
import { Loader2, Zap } from 'lucide-react'
import type { WalletClient } from 'viem'
import { useTokenPacks } from '@/hooks/useTokenPacks'

export function TokenPacksCard(props: {
  accessToken: string | null
  subscriber: `0x${string}`
  walletClient?: WalletClient
}) {
  const { accessToken, subscriber, walletClient } = props
  const { catalog, balance, packs, purchasing, error, purchase } = useTokenPacks({ accessToken, walletClient })
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="glass-card p-6 rounded-2xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-accent-cyan" />
          <span className="font-semibold">Token packs</span>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/20">
          {balance.toLocaleString()} tokens available
        </span>
      </div>
      <p className="text-xs text-text-muted">
        Extra platform LLM tokens beyond your plan quota (30-day rolling). When your daily quota is spent, a token pack
        keeps your chat running before a daily-quota 429.
      </p>

      <div className="grid grid-cols-3 gap-3">
        {catalog.map((pack) => (
          <button
            key={pack.id}
            disabled={purchasing}
            onClick={() => purchase(pack, subscriber)}
            className="rounded-xl border border-white/10 bg-white/5 p-3 text-left hover:border-accent-cyan/40 disabled:opacity-50 transition-colors"
          >
            <div className="font-mono text-sm text-text-primary">{pack.label}</div>
            <div className="text-[11px] text-text-muted mt-0.5">tokens</div>
            <div className="text-sm font-semibold text-accent-cyan mt-1.5">${pack.priceUsd}</div>
            {purchasing && <Loader2 className="w-3.5 h-3.5 animate-spin mt-1 text-accent-cyan" />}
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {packs.length > 0 && (
        <button
          onClick={() => setExpanded(v => !v)}
          className="text-xs text-accent-cyan hover:underline"
        >
          {expanded ? 'Hide' : 'Show'} {packs.length} purchased pack{packs.length > 1 ? 's' : ''}
        </button>
      )}
      {expanded && (
        <ul className="space-y-2 text-xs">
          {packs.map((p) => (
            <li key={p.id} className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2">
              <span className="font-mono text-text-primary">
                {p.remaining.toLocaleString()} / {p.tokens.toLocaleString()} tokens
              </span>
              <span className="text-text-muted">
                {p.status === 'active'
                  ? `expires ${new Date(p.expiresAt).toLocaleDateString()}`
                  : p.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
