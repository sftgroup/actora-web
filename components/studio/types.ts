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

/** 市场分发配置：与「发布」解耦，发布成功后再单独点「上架」才生效。 */
type ListingConfig = {
  /** 对外服务地址（探活与市场调用都指向它），必须 https。 */
  endpoint: string
  protocol: 'a2a' | 'mcp'
  visibility: 'public' | 'unlisted'
  /** 开发者自备法币收款链接（BYO），平台只展示跳转、不代收。 */
  paymentLinkUrl: string
  /** 支付回调密钥（16..200 字符）；留空 = 保持已配置的值。 */
  paymentWebhookSecret: string
}

export type AgentForm = {
  name: string; description: string; prompt: string; tags: string[]
  category: string
  pricingType: 'subscription' | 'per-use'; price: string
  /** 发布方式：链上发布（NFT/on-chain plan）或仅中心化（off-chain central_plans）。 */
  publishMethod: 'chain' | 'central'
  /** 中心化计划的订阅周期（day/week/month/year，仅 publishMethod='central'）。 */
  planPeriod: 'day' | 'week' | 'month' | 'year'
  skills: Skill[]
  listing: ListingConfig
}

export function makeEmptyForm(): AgentForm {
  return {
    name: '', description: '', prompt: '', tags: [], category: '',
    pricingType: 'subscription', price: '', publishMethod: 'chain', planPeriod: 'month',
    skills: [],
    listing: { endpoint: '', protocol: 'a2a', visibility: 'public', paymentLinkUrl: '', paymentWebhookSecret: '' },
  }
}

/** 按次单价换算成美元美分（与网关 `agent_listings.price_usd_cents` 同口径）。 */
export const perCallUsdCents = (price: string): number => {
  const n = Number(price)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

/** 每次调用的单价上限（美分），与网关 `MAX_PER_CALL_USD_CENTS` 一致。 */
const MAX_PER_CALL_USD_CENTS = 10_000_000

/** 按次单价必须能换算成 ≥1 美分，否则上架必然被网关 400 拒绝。 */
const validatePerCallPrice = (form: AgentForm, errors: Record<string, string>) => {
  if (form.pricingType !== 'per-use') return
  const cents = perCallUsdCents(form.price)
  if (cents < 1) errors.price = i18n.t('studioTypes.priceMinUsdCents')
  else if (cents > MAX_PER_CALL_USD_CENTS) errors.price = i18n.t('studioTypes.priceMaxUsdCents')
}

/** 上架前的配置校验（只在点「上架」时使用，不阻断发布）。 */
export const validateListing = (form: AgentForm): Record<string, string> => {
  const errors: Record<string, string> = {}
  const endpoint = form.listing.endpoint.trim()
  // 中心化 Agent 可以平台托管（没有外部服务 → 不填端点）；链上 Agent 必须自托管并探活。
  if (!endpoint) {
    if (form.publishMethod !== 'central') errors.endpoint = i18n.t('studioTypes.listingEndpointRequired')
  } else if (!/^https:\/\/\S+$/i.test(endpoint)) errors.endpoint = i18n.t('studioTypes.listingEndpointHttps')
  const link = form.listing.paymentLinkUrl.trim()
  if (link && !/^https:\/\/\S+$/i.test(link)) errors.paymentLink = i18n.t('studioTypes.listingPaymentLinkHttps')
  const secret = form.listing.paymentWebhookSecret.trim()
  if (secret && (secret.length < 16 || secret.length > 200)) {
    errors.paymentWebhookSecret = i18n.t('studioTypes.listingWebhookSecretLength')
  }
  validatePerCallPrice(form, errors)
  return errors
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
    // endpoint 可选；填了就必须是可远程调用的 https 地址（会写入加密载荷的 execution）。
    const endpoint = (s.endpoint ?? '').trim()
    if (endpoint && !/^https:\/\/\S+$/i.test(endpoint)) {
      errors[`skill_${i}_endpoint`] = i18n.t('studioTypes.skillEndpointHttps', { index: i + 1 })
    }
  })
  return errors
}

export const validatePublish = (form: AgentForm): Record<string, string> => {
  const errors: Record<string, string> = {}
  if (!form.price || Number(form.price) <= 0) errors.price = i18n.t('studioTypes.pricePositive')
  else validatePerCallPrice(form, errors)
  return errors
}
