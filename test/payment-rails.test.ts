// Actora — 支付轨能力探测单测（fiat「前端就绪 + 透明关闭」）
// 覆盖 /api/v1/payments/info 的 rails.fiat.enabled 解析，以及探测失败时的
// fail-closed 兜底（未开通 → 前端置灰卡支付入口，不再走到 checkout 拿 503）。
import { describe, it, expect, beforeEach, vi } from 'vitest'

const state = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
}))

vi.mock('@/lib/gateway', () => ({
  GATEWAY_URL: 'http://gateway.test',
  gatewayFetch: state.gatewayFetch,
}))

import { parseFiatAvailable, fetchFiatAvailable } from '@/lib/payment-rails'

beforeEach(() => {
  state.gatewayFetch.mockReset()
})

describe('parseFiatAvailable', () => {
  it('rails.fiat.enabled === true → 已开通', () => {
    expect(parseFiatAvailable({ rails: { fiat: { enabled: true }, chain: { enabled: true } } })).toBe(true)
  })

  it('rails.fiat.enabled === false → 未开通', () => {
    expect(parseFiatAvailable({ rails: { fiat: { enabled: false } } })).toBe(false)
  })

  it('响应缺 rails / 缺 fiat / 非对象 → 未开通（不抛错）', () => {
    expect(parseFiatAvailable({})).toBe(false)
    expect(parseFiatAvailable({ rails: {} })).toBe(false)
    expect(parseFiatAvailable({ rails: { fiat: {} } })).toBe(false)
    expect(parseFiatAvailable(null)).toBe(false)
    expect(parseFiatAvailable(undefined)).toBe(false)
  })
})

describe('fetchFiatAvailable', () => {
  it('200 + enabled → true，且请求打向公开的 payments/info', async () => {
    state.gatewayFetch.mockResolvedValue({ ok: true, json: async () => ({ rails: { fiat: { enabled: true } } }) })
    await expect(fetchFiatAvailable()).resolves.toBe(true)
    expect(state.gatewayFetch.mock.calls[0][0]).toBe('/api/v1/payments/info')
  })

  it('503（未配置 STRIPE_SECRET_KEY 时的网关形态）→ false', async () => {
    state.gatewayFetch.mockResolvedValue({ ok: false, status: 503, json: async () => ({ error: 'x' }) })
    await expect(fetchFiatAvailable()).resolves.toBe(false)
  })

  it('网络异常 → false（fail-closed，调用方置灰入口而不是崩溃）', async () => {
    state.gatewayFetch.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(fetchFiatAvailable()).resolves.toBe(false)
  })
})
