// components/studio/draft.ts — Studio 五步草稿的本地持久化（sessionStorage）
//
// 五个步骤共享一份内存表单（StudioContext）。此前刷新 / 误关标签页会把已写好的
// 提示词、技能、定价全部丢掉，只能从头再填。这里把「表单 + 本次发布结果」存进
// sessionStorage：仅当前标签页有效，刷新可恢复，关闭标签页自动清空。
//
// 安全：支付回调密钥（listing.paymentWebhookSecret）属于机密，**不落存储**，
// 刷新后需重新填写。

import type { AgentForm, Skill } from './types'
import { makeEmptyForm } from './types'

export const STUDIO_DRAFT_KEY = 'actora.studio.draft.v1'

export type StudioDraftChain = 'central' | 'bsc' | 'ethereum' | 'base'

export type StudioDraftResult = {
  txHash: string | null
  ipfsHash: string | null
  publishedAgentId: number | null
  publishedChain: StudioDraftChain | null
}

export type StudioDraft = { form: AgentForm; result: StudioDraftResult }

const DRAFT_CHAINS: readonly StudioDraftChain[] = ['central', 'bsc', 'ethereum', 'base']
const PLAN_PERIODS: readonly AgentForm['planPeriod'][] = ['day', 'week', 'month', 'year']

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** 只保留已知字段并做类型收敛：存储内容属于外部输入，不能直接展开进表单。 */
function sanitizeForm(raw: unknown): AgentForm {
  const base = makeEmptyForm()
  const f = (raw && typeof raw === 'object' ? raw : {}) as Partial<AgentForm>
  const listing = (f.listing && typeof f.listing === 'object' ? f.listing : {}) as Partial<AgentForm['listing']>
  return {
    name: str(f.name),
    description: str(f.description),
    prompt: str(f.prompt),
    category: str(f.category),
    tags: Array.isArray(f.tags) ? f.tags.filter((x): x is string => typeof x === 'string') : base.tags,
    pricingType: f.pricingType === 'per-use' ? 'per-use' : 'subscription',
    price: str(f.price),
    publishMethod: f.publishMethod === 'central' ? 'central' : 'chain',
    planPeriod: PLAN_PERIODS.includes(f.planPeriod as AgentForm['planPeriod'])
      ? (f.planPeriod as AgentForm['planPeriod'])
      : base.planPeriod,
    skills: Array.isArray(f.skills)
      ? f.skills.map((s): Skill => {
          const skill = (s ?? {}) as Partial<Skill>
          return { name: str(skill.name), description: str(skill.description), endpoint: str(skill.endpoint) }
        })
      : base.skills,
    listing: {
      endpoint: str(listing.endpoint),
      protocol: listing.protocol === 'mcp' ? 'mcp' : 'a2a',
      visibility: listing.visibility === 'unlisted' ? 'unlisted' : 'public',
      paymentLinkUrl: str(listing.paymentLinkUrl),
      // 机密字段：永不从存储恢复。
      paymentWebhookSecret: '',
    },
  }
}

/** 读取草稿；无草稿、结构非法或存储不可用时返回 null。 */
export function loadStudioDraft(): StudioDraft | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(STUDIO_DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { form?: unknown; result?: Partial<StudioDraftResult> } | null
    if (!parsed || typeof parsed !== 'object') return null
    const r = (parsed.result ?? {}) as Partial<StudioDraftResult>
    return {
      form: sanitizeForm(parsed.form),
      result: {
        txHash: typeof r.txHash === 'string' ? r.txHash : null,
        ipfsHash: typeof r.ipfsHash === 'string' ? r.ipfsHash : null,
        publishedAgentId: typeof r.publishedAgentId === 'number' ? r.publishedAgentId : null,
        publishedChain: DRAFT_CHAINS.includes(r.publishedChain as StudioDraftChain)
          ? (r.publishedChain as StudioDraftChain)
          : null,
      },
    }
  } catch {
    return null
  }
}

/** 写入草稿；存储不可用（隐私模式 / 配额）时静默降级为纯内存草稿。 */
export function saveStudioDraft(form: AgentForm, result: StudioDraftResult): void {
  if (typeof window === 'undefined') return
  try {
    const { listing, ...rest } = form
    const { paymentWebhookSecret: _secret, ...safeListing } = listing
    window.sessionStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify({ form: { ...rest, listing: safeListing }, result }))
  } catch {
    // ignore
  }
}

/** 清空草稿（「清空草稿」按钮 / 新建下一个 Agent 时使用）。 */
export function clearStudioDraft(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(STUDIO_DRAFT_KEY)
  } catch {
    // ignore
  }
}
