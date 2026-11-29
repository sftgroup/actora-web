// ---------------------------------------------------------------------------
// Actora — 收款地址卡（072 逻辑抽出，074 供控制台与认领页共用）
// ---------------------------------------------------------------------------
// 语义：payoutAddress 是按次付费 / 订阅 x402 的收款方。
//   置空 = 撤回收款意图 —— 不再生成 402，直接 409，**不回落到平台代收**。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Loader2, Wallet } from 'lucide-react'
import { useAgentPayout } from '@/hooks/useAgentPayout'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentPayout.errUnauthorized',
  NOT_OWNER: 'agentPayout.errNotOwner',
  INVALID_PAYOUT_ADDRESS: 'agentPayout.errInvalidAddress',
  INVALID_PARAMS: 'agentPayout.errInvalidAddress',
  AGENT_NOT_FOUND: 'agentPayout.errAgentNotFound',
  INVALID_AGENT_ID: 'agentPayout.errAgentNotFound',
  NETWORK: 'agentPayout.errNetwork',
  INTERNAL: 'agentPayout.errInternal',
}

export function AgentPayoutCard({
  chain,
  agentId,
  accessToken,
}: {
  chain: SubscriptionChainKey | 'central'
  agentId: number | null
  accessToken: string | null
}) {
  const { t } = useTranslation()
  const { payout, isLoading, isSaving, refetch, save } = useAgentPayout(chain, agentId, accessToken)

  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [clearConfirm, setClearConfirm] = useState(false)

  useEffect(() => {
    setInput(payout?.payoutAddress ?? '')
    setClearConfirm(false)
  }, [payout?.payoutAddress])

  const run = async (fn: () => Promise<unknown>, successKey: string) => {
    setError(null)
    setNotice(null)
    try {
      await fn()
      setNotice(t(successKey))
      void refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'INTERNAL')
    }
  }

  const handleSave = () => run(() => save(input.trim()), 'agentPayout.successSaved')

  const handleClear = () => {
    if (!clearConfirm) {
      setClearConfirm(true)
      return
    }
    setClearConfirm(false)
    void run(() => save(null), 'agentPayout.successCleared')
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{t('agentPayout.current')}: </span>
          <span
            className={`px-2 py-0.5 rounded-full ${
              payout?.source === 'configured'
                ? 'bg-green-400/10 text-green-400'
                : payout?.source === 'owner'
                  ? 'bg-yellow-400/10 text-yellow-400'
                  : 'bg-white/5 text-text-muted'
            }`}
          >
            {t(`agentPayout.source_${payout?.source ?? 'none'}`)}
          </span>
        </div>
        <p className="font-mono text-xs break-all text-text-primary">
          {payout?.payTo ?? t('agentPayout.unset')}
        </p>
        <p className="text-xs text-text-muted">{t(`agentPayout.sourceHint_${payout?.source ?? 'none'}`)}</p>
      </div>

      <div className="space-y-2">
        <label className="text-xs text-text-muted">{t('agentPayout.address')}</label>
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            setClearConfirm(false)
          }}
          placeholder={t('agentPayout.addressPlaceholder')}
          className="input w-full font-mono text-xs"
        />
        <p className="text-xs text-text-muted">{t('agentPayout.hint')}</p>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
        <button onClick={handleSave} disabled={isSaving || !input.trim()} className="btn-primary text-sm py-2">
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
          {isSaving ? t('agentPayout.saving') : t('agentPayout.save')}
        </button>
        {payout?.payTo && (
          <button
            onClick={handleClear}
            disabled={isSaving}
            className={`btn-secondary text-sm py-2 ${clearConfirm ? 'text-red-400' : ''}`}
          >
            {clearConfirm ? t('agentPayout.clearConfirm') : t('agentPayout.clear')}
          </button>
        )}
      </div>

      {clearConfirm && <p className="text-xs text-yellow-400">{t('agentPayout.clearWarning')}</p>}
      {error && (
        <p className="text-xs text-red-400">
          {t(ERROR_KEYS[error] ?? 'agentPayout.errGeneric', { error })}
        </p>
      )}
      {notice && (
        <p className="text-xs text-green-400 flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" /> {notice}
        </p>
      )}
    </div>
  )
}
