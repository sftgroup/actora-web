// Studio 校验器与草稿持久化的单测。
// 校验器被 StepNav（下一步）与发布页实时校验共用，规则错一处两个入口都会放行。
import { beforeEach, describe, expect, it } from 'vitest'
import {
  makeEmptyForm,
  perCallUsdCents,
  validateBasics,
  validatePublish,
  validateSkills,
  type AgentForm,
} from '@/components/studio/types'
import { clearStudioDraft, loadStudioDraft, saveStudioDraft, STUDIO_DRAFT_KEY } from '@/components/studio/draft'

const validBasics = (): AgentForm => ({
  ...makeEmptyForm(),
  name: '回退校验样例',
  description: '这是一段用于单测的合法描述，长度超过二十个字符。',
  prompt: '你是一个用于单测的助手。',
  category: 'coding',
})

const emptyResult = {
  txHash: null,
  ipfsHash: null,
  publishedAgentId: null,
  publishedChain: null,
}

describe('validateBasics', () => {
  it('完整表单 → 无错误', () => {
    expect(validateBasics(validBasics())).toEqual({})
  })

  it('空表单 → 名称/描述/提示词/分类四项都报错', () => {
    expect(Object.keys(validateBasics(makeEmptyForm())).sort()).toEqual(
      ['category', 'description', 'name', 'prompt'].sort(),
    )
  })

  it('边界：名称 3–50 字、描述 ≥20、提示词 ≥10', () => {
    const form = { ...validBasics(), name: 'ab' }
    expect(validateBasics(form).name).toBeTruthy()
    expect(validateBasics({ ...form, name: 'abc' }).name).toBeUndefined()
    expect(validateBasics({ ...form, name: 'x'.repeat(51) }).name).toBeTruthy()

    expect(validateBasics({ ...form, name: 'abc', description: 'x'.repeat(19) }).description).toBeTruthy()
    expect(validateBasics({ ...form, name: 'abc', description: 'x'.repeat(20) }).description).toBeUndefined()

    expect(validateBasics({ ...form, name: 'abc', prompt: 'x'.repeat(9) }).prompt).toBeTruthy()
    expect(validateBasics({ ...form, name: 'abc', prompt: 'x'.repeat(10) }).prompt).toBeUndefined()
  })
})

describe('validateSkills', () => {
  const withSkill = (endpoint?: string): AgentForm => ({
    ...validBasics(),
    skills: [{ name: 'get_balance', description: '', endpoint }],
  })

  it('端点可留空（由 Agent 自身执行）', () => {
    expect(validateSkills(withSkill(''))).toEqual({})
    expect(validateSkills(withSkill(undefined))).toEqual({})
  })

  it('端点必须是 https，http / 相对地址报错', () => {
    expect(validateSkills(withSkill('http://example.com/mcp')).skill_0_endpoint).toBeTruthy()
    expect(validateSkills(withSkill('/mcp')).skill_0_endpoint).toBeTruthy()
    expect(validateSkills(withSkill('https://example.com/mcp')).skill_0_endpoint).toBeUndefined()
  })

  it('技能名为空 → skill_<i>_name', () => {
    const form: AgentForm = { ...validBasics(), skills: [{ name: '  ', description: '' }] }
    expect(validateSkills(form).skill_0_name).toBeTruthy()
  })
})

describe('validatePublish', () => {
  it('价格为空 / 非正数 → price', () => {
    expect(validatePublish({ ...validBasics(), price: '' }).price).toBeTruthy()
    expect(validatePublish({ ...validBasics(), price: '0' }).price).toBeTruthy()
    expect(validatePublish({ ...validBasics(), price: '-1' }).price).toBeTruthy()
  })

  it('订阅价正数即可通过', () => {
    expect(validatePublish({ ...validBasics(), pricingType: 'subscription', price: '0.001' })).toEqual({})
  })

  it('按次价必须 ≥ $0.01 且 ≤ 上限', () => {
    const perUse = { ...validBasics(), pricingType: 'per-use' as const }
    expect(validatePublish({ ...perUse, price: '0.001' }).price).toBeTruthy()
    expect(validatePublish({ ...perUse, price: '0.01' }).price).toBeUndefined()
    expect(validatePublish({ ...perUse, price: '200000' }).price).toBeTruthy()
  })

  it('perCallUsdCents 四舍五入到美分', () => {
    expect(perCallUsdCents('0.015')).toBe(2)
    expect(perCallUsdCents('abc')).toBe(0)
  })
})

describe('Studio 草稿持久化', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  it('保存后能恢复表单与发布结果', () => {
    const form: AgentForm = {
      ...validBasics(),
      pricingType: 'per-use',
      price: '0.01',
      skills: [{ name: 'get_balance', description: '', endpoint: 'https://example.com/mcp' }],
    }
    saveStudioDraft(form, { txHash: '0xabc', ipfsHash: 'QmTest', publishedAgentId: 7, publishedChain: 'base' })

    const draft = loadStudioDraft()
    expect(draft?.form).toMatchObject({
      name: form.name,
      description: form.description,
      pricingType: 'per-use',
      price: '0.01',
      skills: [{ name: 'get_balance', endpoint: 'https://example.com/mcp' }],
    })
    expect(draft?.result).toEqual({
      txHash: '0xabc',
      ipfsHash: 'QmTest',
      publishedAgentId: 7,
      publishedChain: 'base',
    })
  })

  it('支付回调密钥不落存储，恢复后为空', () => {
    const form: AgentForm = {
      ...validBasics(),
      listing: { ...makeEmptyForm().listing, paymentWebhookSecret: 's'.repeat(32) },
    }
    saveStudioDraft(form, emptyResult)

    expect(window.sessionStorage.getItem(STUDIO_DRAFT_KEY)).not.toContain('paymentWebhookSecret')
    expect(loadStudioDraft()?.form.listing.paymentWebhookSecret).toBe('')
  })

  it('脏数据安全降级：类型不符丢弃、非法链归 null、坏 JSON 视为无草稿', () => {
    window.sessionStorage.setItem(
      STUDIO_DRAFT_KEY,
      JSON.stringify({
        form: { name: 123, skills: 'oops', listing: { protocol: 'ws', visibility: 'weird' } },
        result: { publishedChain: 'solana', publishedAgentId: '7' },
      }),
    )
    const draft = loadStudioDraft()
    expect(draft?.form.name).toBe('')
    expect(draft?.form.skills).toEqual([])
    expect(draft?.form.listing.protocol).toBe('a2a')
    expect(draft?.form.listing.visibility).toBe('public')
    expect(draft?.result.publishedChain).toBeNull()
    expect(draft?.result.publishedAgentId).toBeNull()

    window.sessionStorage.setItem(STUDIO_DRAFT_KEY, 'not-json')
    expect(loadStudioDraft()).toBeNull()
  })

  it('clearStudioDraft 之后读不到草稿', () => {
    saveStudioDraft(validBasics(), emptyResult)
    expect(loadStudioDraft()).not.toBeNull()
    clearStudioDraft()
    expect(loadStudioDraft()).toBeNull()
  })
})
