// components/studio/StudioHeader.tsx
'use client'

import { useTranslation } from 'react-i18next'
import { useAccount, useChainId } from 'wagmi'
import { Sparkles } from 'lucide-react'
import { CHAINS, publicChainFromChainId } from '@/lib/chains'
import { useStudio } from './StudioContext'

export function StudioHeader() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  // 发布（register）发在钱包当前网络上，所以这里是「将发布到哪条链」的唯一可见口径。
  const publishChain = publicChainFromChainId(useChainId())
  // 草稿会存在 sessionStorage 里（刷新可恢复），这里提供显式清空入口，避免旧草稿一直跟着走。
  const { form, txHash, resetDraft } = useStudio()
  const hasDraft = Boolean(form.name || form.description || form.prompt || form.skills.length || form.price || txHash)
  const onClearDraft = () => {
    if (!window.confirm(t('studio.clearDraftConfirm'))) return
    resetDraft()
  }

  const network = !isConnected
    ? { text: t('studio.publishNetworkDisconnected'), cls: 'text-text-muted border-white/10' }
    : publishChain
      ? { text: CHAINS[publishChain].label, cls: 'text-accent-cyan border-accent-cyan/20' }
      : { text: t('studio.publishNetworkUnsupported'), cls: 'text-yellow-400 border-yellow-400/20' }

  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="heading-md flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-accent-purple" />
          </div>
          {t('studio.title')}
        </h1>
        <p className="body text-text-secondary mt-1">{t('studio.desc')}</p>
      </div>
      <div className="flex items-center gap-3 text-xs">
        {hasDraft && (
          <button type="button" onClick={onClearDraft} className="text-text-muted hover:text-red-400 transition-colors">
            {t('studio.clearDraft')}
          </button>
        )}
        <span className="text-text-muted">{t('studio.publishNetwork')}</span>
        <span className={`px-2 py-0.5 rounded-full border ${network.cls}`}>{network.text}</span>
      </div>
    </div>
  )
}
