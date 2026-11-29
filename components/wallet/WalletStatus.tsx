'use client'

import { useAccount, useChainId } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { Wallet, AlertCircle } from 'lucide-react'
import { supportedChains } from '@/lib/wagmi/config'
import { shortAddress } from '@/lib/format'

export function WalletStatus() {
  const { t } = useTranslation()
  const { isConnected, address } = useAccount()
  const chainId = useChainId()

  const getChainName = (id: number) =>
    supportedChains.find(c => c.id === id)?.name || t('walletStatus.chainFallback', { id })

  if (!isConnected) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-lg">
        <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
        <span className="text-xs text-amber-400">{t('walletStatus.notConnected')}</span>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Wallet className="w-3.5 h-3.5 text-text-muted" />
      <span className="truncate min-w-0 text-text-secondary">{shortAddress(address)}</span>
      <span className="whitespace-nowrap shrink-0 px-1.5 py-0.5 bg-accent-purple/10 text-accent-purple rounded text-[10px] font-medium">{getChainName(chainId)}</span>
    </div>
  )
}
