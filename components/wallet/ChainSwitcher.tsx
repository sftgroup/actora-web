// ---------------------------------------------------------------------------
// Actora — 链切换器（B-2 多链切换 UI）
// ---------------------------------------------------------------------------
// 钱包徽标内切换当前链（OxaChain 默认 / Base Sepolia）。
// 切换后 usePocketxWallet 重预测智能账户地址（地址绑定 chainId）并刷新余额。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Loader2, Network } from 'lucide-react'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'

export function ChainSwitcher({ compact = true }: { compact?: boolean }) {
  const { t } = useTranslation()
  const { chainAlias, chains, setChain } = usePocketxWallet()
  const [open, setOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const current = chains.find(c => c.id === chainAlias)

  const handleSelect = async (id: string) => {
    if (id === chainAlias) { setOpen(false); return }
    setSwitching(true)
    setOpen(false)
    try {
      await setChain(id)
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        disabled={switching}
        className="flex items-center gap-1 px-2 py-1 bg-white/5 border border-white/10 rounded-md text-[11px] text-text-muted hover:text-text-primary hover:border-white/20 transition-colors disabled:opacity-50"
        title={t('chainSwitcher.switchNetwork')}
      >
        {switching ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Network className="w-2.5 h-2.5" />}
        {!compact && <span>{current?.label ?? chainAlias}</span>}
        <ChevronDown className="w-2.5 h-2.5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full right-0 mt-1 z-20 min-w-[140px] glass-card p-1 rounded-lg">
            {chains.map(c => (
              <button
                key={c.id}
                onClick={() => handleSelect(c.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                  c.id === chainAlias ? 'bg-brand-primary/10 text-brand-primary' : 'text-text-primary hover:bg-white/5'
                }`}
              >
                <span>{c.label}</span>
                <span className="text-[10px] text-text-muted">#{c.chainId}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
