// ---------------------------------------------------------------------------
// Actora — SessionKeyBudgetPicker（Session Key 授权预算选择）
// ---------------------------------------------------------------------------
// SessionKeyAuthorizeCard 与 AgentWalletSessionKeyCard 共用的预算档位 +
// 自定义输入。纯受控组件，状态归调用方。
// ---------------------------------------------------------------------------

'use client'

import { useTranslation } from 'react-i18next'
import { SESSION_KEY_BUDGET_PRESETS } from '@/hooks/useSessionKeyAuthorization'

export function SessionKeyBudgetPicker({ budget, customBudget, onBudget, onCustom }: {
  budget: number
  customBudget: string
  onBudget: (v: number) => void
  onCustom: (v: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {SESSION_KEY_BUDGET_PRESETS.map(p => (
        <button key={p} onClick={() => { onBudget(p); onCustom('') }}
          className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
            customBudget === '' && budget === p
              ? 'border-accent-cyan bg-accent-cyan/10 text-accent-cyan'
              : 'border-white/10 text-text-secondary hover:border-white/25'
          }`}>
          {p} BNB
        </button>
      ))}
      <input
        value={customBudget}
        onChange={e => { onCustom(e.target.value); if (e.target.value) onBudget(0) }}
        placeholder={t('sessionKeyBudgetPicker.customPlaceholder')}
        inputMode="numeric"
        className="w-24 px-2 py-1 rounded-lg text-xs bg-black/30 border border-white/10 focus:border-accent-cyan outline-none"
      />
    </div>
  )
}
