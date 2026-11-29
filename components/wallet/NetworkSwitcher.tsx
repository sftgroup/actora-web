'use client'

import { useState } from 'react'
import { useAccount, useSwitchChain, useChainId } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { Globe, CheckCircle } from 'lucide-react'
import { supportedChains } from '@/lib/wagmi/config'
import { isUserRejectedError } from '@/hooks/useEnsureChain'

export function NetworkSwitcher() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const [showNetworks, setShowNetworks] = useState(false)
  const [switchError, setSwitchError] = useState<string | null>(null)
  const { mutateAsync: switchChainAsync, isPending } = useSwitchChain()
  const chainId = useChainId()
  const currentChain = supportedChains.find(c => c.id === chainId)

  // 未连接时没有可切换的钱包网络，不渲染（也避免点击触发 ConnectorNotConnectedError）。
  if (!isConnected) return null

  const handleSwitch = async (targetChainId: (typeof supportedChains)[number]['id']) => {
    setShowNetworks(false)
    setSwitchError(null)
    try {
      await switchChainAsync({ chainId: targetChainId })
    } catch (err) {
      // 用户主动取消不算错误；其它失败（钱包不支持 / 添加链失败）给出提示，不自动重试。
      if (!isUserRejectedError(err)) setSwitchError(t('common.switchFailed'))
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setShowNetworks(!showNetworks)}
        disabled={isPending}
        className="btn-ghost text-sm py-1.5"
      >
        <Globe className="w-3.5 h-3.5" />
        <span>{currentChain ? currentChain.name : t('common.wrongNetwork')}</span>
      </button>

      {switchError && (
        <div className="absolute top-full right-0 mt-2 w-56 p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 z-50">
          {switchError}
        </div>
      )}

      {showNetworks && (
        <div className="absolute top-full right-0 mt-2 w-44 glass-card p-2 z-50">
          <h3 className="text-[10px] font-semibold text-text-muted mb-1 px-2 uppercase tracking-wider">{t('common.selectNetwork')}</h3>
          {supportedChains.map((chain) => {
            const isCurrentChain = chain.id === chainId
            return (
              <button
                key={chain.id}
                onClick={() => { void handleSwitch(chain.id) }}
                disabled={isPending || isCurrentChain}
                className="flex items-center justify-between w-full px-3 py-2 text-left hover:bg-white/5 rounded-lg transition-colors disabled:opacity-50"
              >
                <span className="text-xs font-medium text-text-primary">
                  {chain.name} {isCurrentChain && <CheckCircle className="inline w-3 h-3 text-green-400 ml-1" />}
                </span>
                {isPending && <div className="w-1.5 h-1.5 bg-accent-purple rounded-full animate-pulse" />}
              </button>
            )
          })}
        </div>
      )}
      {showNetworks && <div className="fixed inset-0 z-40" onClick={() => setShowNetworks(false)} />}
    </div>
  )
}
