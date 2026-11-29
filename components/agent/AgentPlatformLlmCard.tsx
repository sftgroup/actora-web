// ---------------------------------------------------------------------------
// Actora — 平台模型兜底卡（P6）
// ---------------------------------------------------------------------------
// 开发者未配置默认 LLM Key 时，可让平台模型代为执行游客 / API Key 调用；
// token 计入 agent 所有者租户，不向游客收费。日上限防匿名流量烧额度。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Cpu, Loader2 } from 'lucide-react'
import { useAgentPlatformLlm } from '@/hooks/useAgentPlatformLlm'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentPlatformLlm.errUnauthorized',
  NOT_OWNER: 'agentPlatformLlm.errNotOwner',
  INVALID_PARAMS: 'agentPlatformLlm.errAgentNotFound',
  AGENT_NOT_FOUND: 'agentPlatformLlm.errAgentNotFound',
  INVALID_ENABLED: 'agentPlatformLlm.errInvalidModel',
  INVALID_MODEL: 'agentPlatformLlm.errInvalidModel',
  INVALID_DAILY_LIMIT: 'agentPlatformLlm.errInvalidDailyLimit',
  NO_UPDATES: 'agentPlatformLlm.errGeneric',
  NETWORK: 'agentPlatformLlm.errNetwork',
  INTERNAL: 'agentPlatformLlm.errInternal',
}

export function AgentPlatformLlmCard({
  chain,
  agentId,
  accessToken,
}: {
  chain: SubscriptionChainKey | 'central'
  agentId: number | null
  accessToken: string | null
}) {
  const { t } = useTranslation()
  const { settings, isLoading, isSaving, refetch, save } = useAgentPlatformLlm(
    chain,
    agentId,
    accessToken,
  )

  const [enabled, setEnabled] = useState(false)
  const [model, setModel] = useState('')
  const [dailyLimit, setDailyLimit] = useState('500')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!settings) return
    setEnabled(settings.enabled)
    setModel(settings.model ?? '')
    setDailyLimit(String(settings.dailyLimit))
  }, [settings])

  const handleSave = async () => {
    setError(null)
    setNotice(null)
    const limit = Number(dailyLimit)
    if (!Number.isInteger(limit) || limit < 0 || limit > 100_000) {
      setError('INVALID_DAILY_LIMIT')
      return
    }
    try {
      await save({ enabled, model: model.trim() || null, dailyLimit: limit })
      setNotice(t('agentPlatformLlm.successSaved'))
      void refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'INTERNAL')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>{t('agentPlatformLlm.status')}: </span>
        <span
          className={`px-2 py-0.5 rounded-full ${
            settings?.enabled
              ? 'bg-green-400/10 text-green-400'
              : 'bg-white/5 text-text-muted'
          }`}
        >
          {t(settings?.enabled ? 'agentPlatformLlm.statusOn' : 'agentPlatformLlm.statusOff')}
        </span>
      </div>

      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="mt-0.5"
        />
        <span className="space-y-1">
          <span className="block text-sm text-text-primary">{t('agentPlatformLlm.enabled')}</span>
          <span className="block text-xs text-text-muted">{t('agentPlatformLlm.enabledHint')}</span>
        </span>
      </label>

      <div className="space-y-2">
        <label className="text-xs text-text-muted">{t('agentPlatformLlm.model')}</label>
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder={t('agentPlatformLlm.modelPlaceholder')}
          className="input w-full font-mono text-xs"
          maxLength={120}
        />
        <p className="text-xs text-text-muted">{t('agentPlatformLlm.modelHint')}</p>
      </div>

      <div className="space-y-2">
        <label className="text-xs text-text-muted">{t('agentPlatformLlm.dailyLimit')}</label>
        <input
          value={dailyLimit}
          onChange={(e) => setDailyLimit(e.target.value.replace(/[^\d]/g, ''))}
          inputMode="numeric"
          className="input w-full font-mono text-xs"
        />
        <p className="text-xs text-text-muted">{t('agentPlatformLlm.dailyLimitHint')}</p>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
        <button onClick={handleSave} disabled={isSaving} className="btn-primary text-sm py-2">
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
          {isSaving ? t('agentPlatformLlm.saving') : t('agentPlatformLlm.save')}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-400">
          {t(ERROR_KEYS[error] ?? 'agentPlatformLlm.errGeneric', { error })}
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
