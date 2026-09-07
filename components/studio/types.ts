// components/studio/types.ts — Shared types & validation for Studio routes
'use client'

import i18n from '@/lib/i18n'

export type Skill = { name: string; description: string; endpoint?: string }

// Must stay in sync with @actora/sdk AGENT_CATEGORIES
export const AGENT_CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'operations', label: 'studioTypes.catOperations' },
  { value: 'customer-service', label: 'studioTypes.catCustomerService' },
  { value: 'sales', label: 'studioTypes.catSales' },
  { value: 'personal-assistant', label: 'studioTypes.catPersonalAssistant' },
  { value: 'coding', label: 'studioTypes.catCoding' },
  { value: 'server-monitoring', label: 'studioTypes.catServerMonitoring' },
  { value: 'airdrop', label: 'studioTypes.catAirdrop' },
  { value: 'quant-trading', label: 'studioTypes.catQuantTrading' },
  { value: 'data-analysis', label: 'studioTypes.catDataAnalysis' },
  { value: 'content', label: 'studioTypes.catContent' },
  { value: 'security', label: 'studioTypes.catSecurity' },
  { value: 'finance', label: 'studioTypes.catFinance' },
  { value: 'other', label: 'studioTypes.catOther' },
]

export type AgentForm = {
  name: string; description: string; prompt: string; tags: string[]
  category: string
  pricingType: 'subscription' | 'per-use'; price: string
  /** 发布方式：链上发布（NFT/on-chain plan）或仅中心化（off-chain central_plans）。 */
  publishMethod: 'chain' | 'central'
  /** 中心化计划的订阅周期（day/week/month/year，仅 publishMethod='central'）。 */
  planPeriod: 'day' | 'week' | 'month' | 'year'
  skills: Skill[]
}

export function makeEmptyForm(): AgentForm {
  return {
    name: '', description: '', prompt: '', tags: [], category: '',
    pricingType: 'subscription', price: '', publishMethod: 'chain', planPeriod: 'month',
    skills: [],
  }
}

export const validateBasics = (form: AgentForm): Record<string, string> => {
  const errors: Record<string, string> = {}
  if (!form.name.trim()) errors.name = i18n.t('studioTypes.nameRequired')
  else if (form.name.length < 3) errors.name = i18n.t('studioTypes.nameMinLength')
  else if (form.name.length > 50) errors.name = i18n.t('studioTypes.nameMaxLength')
  if (!form.description.trim()) errors.description = i18n.t('studioTypes.descRequired')
  else if (form.description.length < 20) errors.description = i18n.t('studioTypes.descMinLength')
  if (!form.prompt.trim()) errors.prompt = i18n.t('studioTypes.promptRequired')
  else if (form.prompt.length < 10) errors.prompt = i18n.t('studioTypes.promptMinLength')
  if (!form.category) errors.category = i18n.t('studioTypes.categoryRequired')
  return errors
}

export const validateSkills = (form: AgentForm): Record<string, string> => {
  const errors: Record<string, string> = {}
  form.skills.forEach((s, i) => {
    if (!s.name.trim()) errors[`skill_${i}_name`] = i18n.t('studioTypes.skillNameRequired', { index: i + 1 })
    // description is optional — only validate name
  })
  return errors
}

export const validatePublish = (form: AgentForm): Record<string, string> => {
  const errors: Record<string, string> = {}
  if (!form.price || Number(form.price) <= 0) errors.price = i18n.t('studioTypes.pricePositive')
  return errors
}
