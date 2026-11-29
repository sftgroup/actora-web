// components/studio/StepIndicator.tsx — Shared step nav bar
'use client'

import { useTranslation } from 'react-i18next'
import { Sparkles, Hexagon, Zap, Shield, Check, FlaskConical } from 'lucide-react'

interface Props { current: number }

export function StepIndicator({ current }: Props) {
  const { t } = useTranslation()
  const STEPS = [
    { id: 1, label: t('studio.basics'), icon: Hexagon },
    { id: 2, label: t('studio.skills'), icon: Zap },
    { id: 3, label: t('studio.encrypt'), icon: Shield },
    { id: 4, label: t('studio.publish'), icon: Check },
    { id: 5, label: t('studio.test'), icon: FlaskConical },
  ]

  return (
    <div className="glass-card p-3 sm:p-4">
      <div className="flex items-center justify-between gap-1 sm:gap-0 overflow-x-auto">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className={`flex items-center gap-2 px-2 sm:px-3 py-2 rounded-lg text-sm transition-colors ${
              current === s.id ? 'bg-accent-purple/15 text-accent-purple border border-accent-purple/20' :
              current > s.id ? 'text-text-muted' : 'text-text-muted opacity-60'
            }`}>
              <s.icon className="w-4 h-4" />
              <span className="hidden sm:inline">{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`w-3 sm:w-8 h-px shrink-0 ${current > s.id ? 'bg-accent-purple/30' : 'bg-white/5'}`} />}
          </div>
        ))}
      </div>
    </div>
  )
}
