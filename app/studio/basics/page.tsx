// app/studio/basics/page.tsx — Step 1: Agent Basics
'use client'

import { useTranslation } from 'react-i18next'
import { useStudio } from '@/components/studio/StudioContext'
import { StepNav } from '@/components/studio/StepNav'
import { AGENT_CATEGORY_OPTIONS } from '@/components/studio/types'

const PRESET_TAGS = [
  'Customer Service', 'Sales', 'Marketing', 'Trading',
  'Security Audit', 'Data Analysis', 'Code Review', 'Content Writing',
  'Legal', 'Finance', 'Healthcare', 'Education',
  'Social Media', 'DeFi', 'NFT', 'Gaming', 'Other',
]

export default function BasicsPage() {
  const { t } = useTranslation()
  const { form, setForm, fieldErrors } = useStudio()

  const toggleTag = (tag: string) => {
    const next = form.tags.includes(tag)
      ? form.tags.filter(t => t !== tag)
      : [...form.tags, tag]
    setForm({ ...form, tags: next })
  }

  return (
    <>
      <div className="glass-card p-6 space-y-5">
        <h2 className="text-lg font-semibold">{t('studio.basicsTitle')}</h2>
        {/* 发布方式：链上发布（NFT）或仅中心化（off-chain，不发布在链上） */}
        <div>
          <label className="text-sm text-text-secondary mb-2 block">发布方式</label>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setForm({...form, publishMethod: 'chain'})}
              className={`p-4 rounded-xl border text-left transition-colors ${form.publishMethod === 'chain' ? 'border-accent-purple bg-accent-purple/10' : 'border-white/5 bg-white/3 hover:bg-white/5'}`}>
              <div className="text-sm font-medium mb-1">链上发布</div>
              <div className="text-xs text-text-muted">注册为链上 Agent（NFT + on-chain plan）</div>
            </button>
            <button type="button" onClick={() => setForm({...form, publishMethod: 'central'})}
              className={`p-4 rounded-xl border text-left transition-colors ${form.publishMethod === 'central' ? 'border-accent-cyan bg-accent-cyan/10' : 'border-white/5 bg-white/3 hover:bg-white/5'}`}>
              <div className="text-sm font-medium mb-1">仅中心化</div>
              <div className="text-xs text-text-muted">不发布在链上，走中心化市场（x402 周期订阅）</div>
            </button>
          </div>
          {form.publishMethod === 'central' && (
            <div className="mt-3 flex items-center gap-3">
              <label className="text-sm text-text-secondary">默认订阅周期</label>
              <select value={form.planPeriod}
                onChange={e => setForm({ ...form, planPeriod: e.target.value as typeof form.planPeriod })}
                className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-sm text-text-secondary focus:outline-none focus:border-accent-cyan/40">
                {(['day', 'week', 'month', 'year'] as const).map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">{t('studio.nameLabel')}</label>
            <input value={form.name} onChange={e => setForm({...form, name: e.target.value})}
              placeholder={t('studio.namePlaceholder')}
              className={`w-full px-4 py-2.5 bg-white/5 border rounded-xl text-sm focus:outline-none focus:bg-white/8 transition-colors ${fieldErrors.name ? 'border-red-400/40' : 'border-white/5 focus:border-accent-purple/40'}`} />
            {fieldErrors.name && <p className="text-xs text-red-400 mt-1">{fieldErrors.name}</p>}
          </div>
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">{t('studio.descLabel')} <span className="text-text-muted">(至少 20 个字符)</span></label>
            <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})}
              placeholder={t('studio.descPlaceholder')} rows={3}
              className={`w-full px-4 py-2.5 bg-white/5 border rounded-xl text-sm focus:outline-none focus:bg-white/8 transition-colors resize-none ${fieldErrors.description ? 'border-red-400/40' : 'border-white/5 focus:border-accent-purple/40'}`} />
            {fieldErrors.description && <p className="text-xs text-red-400 mt-1">{fieldErrors.description}</p>}
          </div>
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">{t('studio.promptLabel')}</label>
            <textarea value={form.prompt} onChange={e => setForm({...form, prompt: e.target.value})}
              placeholder={t('studio.promptPlaceholder')} rows={4}
              className={`w-full px-4 py-2.5 bg-white/5 border rounded-xl text-sm focus:outline-none focus:bg-white/8 transition-colors resize-none font-mono ${fieldErrors.prompt ? 'border-red-400/40' : 'border-white/5 focus:border-accent-purple/40'}`} />
            {fieldErrors.prompt && <p className="text-xs text-red-400 mt-1">{fieldErrors.prompt}</p>}
          </div>
          <div>
            <label className="text-sm text-text-secondary mb-2 block">{t('studio.tagsLabel')}</label>
            <div className="flex flex-wrap gap-2">
              {PRESET_TAGS.map(tag => {
                const selected = form.tags.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      selected
                        ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/20'
                        : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary hover:border-white/10'
                    }`}
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
            {form.tags.length > 0 && (
              <p className="text-xs text-text-muted mt-2">
                Selected: {form.tags.join(', ')}
              </p>
            )}
          </div>
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">
              应用类别 Category <span className="text-red-400">*</span>
              <span className="text-text-muted text-xs">（决定 Agent 落入哪个应用分类 / 筛选）</span>
            </label>
            <select
              value={form.category}
              onChange={e => setForm({ ...form, category: e.target.value })}
              className={`w-full px-4 py-2.5 bg-white/5 border rounded-xl text-sm focus:outline-none focus:bg-white/8 transition-colors ${fieldErrors.category ? 'border-red-400/40' : 'border-white/5 focus:border-accent-purple/40'}`}
            >
              <option value="">选择应用类别…</option>
              {AGENT_CATEGORY_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            {fieldErrors.category && <p className="text-xs text-red-400 mt-1">{fieldErrors.category}</p>}
          </div>
        </div>
      </div>
      <StepNav step={1} />
    </>
  )
}
