// Actora — auto-renew Gateway 客户端 lib 单测（docs/test-cases-aa-auto-renew.md 用例 110）
// 覆盖 listAutoRenew / enableAutoRenew 的路径拼接、Authorization 头、
// 错误映射 parseError（{error} 字段 vs HTTP 状态码兜底）。
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const state = vi.hoisted(() => ({
  fetchRes: { ok: true, status: 200, json: async () => ({ rows: [] }) } as any,
  gatewayFetch: vi.fn(),
}))

vi.mock('@/lib/gateway', () => ({
  GATEWAY_URL: 'http://gateway.test',
  gatewayFetch: state.gatewayFetch,
}))

// 在 vi.mock 之后再导入被测模块
import {
  listAutoRenew,
  enableAutoRenew,
  confirmAutoRenew,
  resumeAutoRenew,
  revokeAutoRenew,
  disableAutoRenew,
  AA_RELAY_SERVICE_FEE_WEI,
} from '@/lib/auto-renew'
import { resolvePlanIdForSubscription } from '@/hooks/user/useUserSubscriptions'

beforeEach(() => {
  state.gatewayFetch.mockReset()
  state.fetchRes = { ok: true, status: 200, json: async () => ({ rows: [] }) }
  state.gatewayFetch.mockImplementation(async () => state.fetchRes)
})

describe('listAutoRenew', () => {
  it('成功 → 返回 rows，携带 Bearer 头', async () => {
    const row = { agent_id: 1, plan_id: 1, renew_status: 'enabled' }
    state.fetchRes = { ok: true, status: 200, json: async () => ({ rows: [row] }) }
    const r = await listAutoRenew('tok-1')
    expect(r).toEqual([row])
    const [path, init] = state.gatewayFetch.mock.calls[0]
    expect(path).toBe('/api/v1/billing/auto-renew')
    expect(init.headers.Authorization).toBe('Bearer tok-1')
  })

  it('返回 {error} → 抛该文案（110）', async () => {
    state.fetchRes = { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
    await expect(listAutoRenew('tok-1')).rejects.toThrow('boom')
  })

  it('非 JSON 错误响应 → 兜底 HTTP <status>', async () => {
    state.fetchRes = { ok: false, status: 502, json: async () => { throw new Error('bad json') } }
    await expect(listAutoRenew('tok-1')).rejects.toThrow('HTTP 502')
  })
})

describe('enableAutoRenew', () => {
  it('成功 → 返回 draft，POST + JSON body', async () => {
    const draft = { accountAddress: '0x2222222222222222222222222222222222222222', digest: '0x' + 'aa'.repeat(32) }
    state.fetchRes = { ok: true, status: 200, json: async () => draft }
    const r = await enableAutoRenew('tok-1', { agentId: 1, planId: 1, subscriptionId: 10, planPriceWei: '1000000000000000' })
    expect(r).toEqual(draft)
    const [path, init] = state.gatewayFetch.mock.calls[0]
    expect(path).toBe('/api/v1/billing/auto-renew/enable')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ agentId: 1, planId: 1, subscriptionId: 10, planPriceWei: '1000000000000000' })
  })

  it('{error} → 抛文案', async () => {
    state.fetchRes = { ok: false, status: 409, json: async () => ({ error: 'Residual session detected, revoke first' }) }
    await expect(enableAutoRenew('tok-1', { agentId: 1, planId: 1, subscriptionId: 10, planPriceWei: '1' }))
      .rejects.toThrow('Residual session detected, revoke first')
  })
})

describe('常量与生产一致', () => {
  it('AA_RELAY_SERVICE_FEE_WEI 与网关/relay 生产对齐（0.00246 OXA）', () => {
    expect(AA_RELAY_SERVICE_FEE_WEI).toBe(BigInt('2460000000000000'))
  })
})

describe('chain 透传（多链路由）', () => {
  it('5 个写端点的 body 都带上 chain，路径不变', async () => {
    state.fetchRes = { ok: true, status: 200, json: async () => ({ ok: true }) }
    await enableAutoRenew('tok-1', { agentId: 1, planId: 2, subscriptionId: 3, planPriceWei: '1', chain: 'bsc' })
    await confirmAutoRenew('tok-1', { agentId: 1, planId: 2, ownerSignature: '0xsig', chain: 'bsc' })
    await resumeAutoRenew('tok-1', { agentId: 1, planId: 2, chain: 'bsc' })
    await revokeAutoRenew('tok-1', { agentId: 1, planId: 2, disableUserOpHash: '0xop', ownerSignature: '0xsig', chain: 'bsc' })
    await disableAutoRenew('tok-1', { agentId: 1, planId: 2, chain: 'bsc' })

    expect(state.gatewayFetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/v1/billing/auto-renew/enable',
      '/api/v1/billing/auto-renew/confirm',
      '/api/v1/billing/auto-renew/resume',
      '/api/v1/billing/auto-renew/revoke',
      '/api/v1/billing/auto-renew/disable',
    ])
    expect(state.gatewayFetch.mock.calls.map(([, init]) => JSON.parse(init.body).chain))
      .toEqual(['bsc', 'bsc', 'bsc', 'bsc', 'bsc'])
  })
})

// planId 反查派生：v3 订阅结构体不落 planId，按 (period, amountPaid, payToken) 在该 agent 该链的计划集里反查。
// 与链上等价性论证见 hooks/user/useUserSubscriptions.ts 注释。
describe('resolvePlanIdForSubscription（按链反查派生 planId）', () => {
  const stubPlans = (plans: unknown[], ok = true) => {
    const f = vi.fn(async () => ({ ok, json: async () => ({ subscriptionPlans: plans }) }))
    vi.stubGlobal('fetch', f)
    return f
  }

  afterEach(() => { vi.unstubAllGlobals() })

  it('按 (period, price) 命中 → 返回该 planId，且请求带上链', async () => {
    const f = stubPlans([
      { planId: 7, period: 'month', price: '5000000', payToken: 'native' },
      { planId: 9, period: 'month', price: '9000000', payToken: 'native' },
    ])
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '9000000', payToken: 'native',
    })).resolves.toBe(9)
    expect(f.mock.calls[0][0]).toBe('http://gateway.test/api/v1/agents/12?chain=bsc')
  })

  it('周期相同但价格与 amountPaid 不符 → null（不会错认计划）', async () => {
    stubPlans([{ planId: 7, period: 'month', price: '5000000', payToken: 'native' }])
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '4000000', payToken: 'native',
    })).resolves.toBeNull()
  })

  it('amountPaid 为 bigint（链上原样）→ 命中', async () => {
    stubPlans([{ planId: 3, period: 'year', price: '1000000000000000000', payToken: 'native' }])
    await expect(resolvePlanIdForSubscription({
      chain: 'oxachain', agentId: 1, period: 'year', amountPaid: BigInt('1000000000000000000'), payToken: 'native',
    })).resolves.toBe(3)
  })

  it('网关非 2xx → null（不抛错，卡片退化为不可开启而非崩溃）', async () => {
    stubPlans([], false)
    await expect(resolvePlanIdForSubscription({
      chain: 'base', agentId: 5, period: 'month', amountPaid: '1', payToken: 'native',
    })).resolves.toBeNull()
  })

  it('缺 agentId / period → null 且不发请求', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await expect(resolvePlanIdForSubscription({ chain: 'bsc', agentId: 0, period: 'month', amountPaid: '1', payToken: 'native' })).resolves.toBeNull()
    await expect(resolvePlanIdForSubscription({ chain: 'bsc', agentId: 1, period: '', amountPaid: '1', payToken: 'native' })).resolves.toBeNull()
    expect(f).not.toHaveBeenCalled()
  })
})

// 计价币必须参与反查键：同 agent 同链上「价格 + 周期完全相同、仅计价币不同」的两个计划，
// 只按 (period, price) 反查会命中错的那个 ⇒ 按错精度展示、按错资产调 processPayment。
describe('resolvePlanIdForSubscription（payToken 参与反查键）', () => {
  const BSC_USDC = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d'
  const stubPlans = (plans: unknown[]) => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ subscriptionPlans: plans }) }))
    vi.stubGlobal('fetch', f)
    return f
  }
  // 撞键样本：同价同周期，一个原生币、一个 BSC USDC
  const colliding = [
    { planId: 4, period: 'month', price: '1000000', payToken: 'native' },
    { planId: 5, period: 'month', price: '1000000', payToken: BSC_USDC },
  ]

  afterEach(() => { vi.unstubAllGlobals() })

  it('订阅计价币为 USDC → 命中 USDC 那条（不是同价的原生币计划）', async () => {
    stubPlans(colliding)
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '1000000', payToken: BSC_USDC,
    })).resolves.toBe(5)
  })

  it('订阅计价币为原生币 → 命中原生币那条', async () => {
    stubPlans(colliding)
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '1000000', payToken: 'native',
    })).resolves.toBe(4)
  })

  it('链上原生币的 ZERO_ADDRESS 与网关的 "native" 视为同一种币', async () => {
    stubPlans(colliding)
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '1000000',
      payToken: '0x0000000000000000000000000000000000000000',
    })).resolves.toBe(4)
  })

  it('地址大小写不一致也视为同一种币', async () => {
    stubPlans([{ planId: 5, period: 'month', price: '1000000', payToken: BSC_USDC.toUpperCase().replace('0X', '0x') }])
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '1000000', payToken: BSC_USDC.toLowerCase(),
    })).resolves.toBe(5)
  })

  it('计价币不匹配（该币无同价计划）→ null，不退化成按同价乱猜', async () => {
    stubPlans([{ planId: 4, period: 'month', price: '1000000', payToken: 'native' }])
    await expect(resolvePlanIdForSubscription({
      chain: 'bsc', agentId: 12, period: 'month', amountPaid: '1000000', payToken: BSC_USDC,
    })).resolves.toBeNull()
  })
})
