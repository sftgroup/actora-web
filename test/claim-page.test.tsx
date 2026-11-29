// Actora — /claim 一次性领取页
// 覆盖：code / session_id 两种凭证、一次性展示 Key 与 MCP 配置、已用/过期提示、
// 缺少凭证、以及同一凭证只请求一次（React StrictMode 去重）。
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import '@/lib/i18n'
import ClaimPage from '@/app/claim/page'

vi.mock('@/components/layout/Header', () => ({
  Header: () => <div>header</div>,
}))

const fetchMock = vi.fn()

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('/claim 领取 API Key', () => {
  it('用 code 领取 → 展示 Key（仅一次）与 MCP 配置', async () => {
    window.history.pushState({}, '', '/claim?code=claim_abc')
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        apiKey: 'actora_once_key',
        email: 'buyer@example.com',
        purpose: 'agent-subscription',
        agentId: 12,
        chain: 'bsc',
      })
    )

    render(<ClaimPage />)

    expect(await screen.findByText('actora_once_key')).toBeTruthy()
    expect(screen.getByText('buyer@example.com')).toBeTruthy()
    expect(screen.getByText(/Shown only once/)).toBeTruthy()
    expect(screen.getByText(/X-Api-Key/)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/api/v1/claims/code')
    expect(JSON.parse(init.body)).toEqual({ code: 'claim_abc' })
  })

  it('用 session_id 领取 → 调平台 Stripe 领取接口', async () => {
    window.history.pushState({}, '', '/claim?session_id=cs_test_1')
    fetchMock.mockResolvedValue(
      jsonResponse(200, { apiKey: 'actora_plan_key', email: 'buyer@example.com', purpose: 'tenant-plan' })
    )

    render(<ClaimPage />)

    expect(await screen.findByText('actora_plan_key')).toBeTruthy()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/api/v1/claims/stripe')
    expect(JSON.parse(init.body)).toEqual({ sessionId: 'cs_test_1' })
  })

  it('已用或过期（404）→ 提示重新购买', async () => {
    window.history.pushState({}, '', '/claim?code=claim_used')
    fetchMock.mockResolvedValue(jsonResponse(404, { error: 'Claim code is invalid, expired, or already used' }))

    render(<ClaimPage />)

    expect(await screen.findByText(/already been used or has expired/)).toBeTruthy()
    expect(screen.queryByText(/X-Api-Key/)).toBeNull()
  })

  it('缺少凭证 → 提示链接无效，不发请求', async () => {
    window.history.pushState({}, '', '/claim')

    render(<ClaimPage />)

    expect(await screen.findByText(/claim link is invalid/)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('同一凭证重复挂载 → 只请求一次（StrictMode 去重）', async () => {
    window.history.pushState({}, '', '/claim?code=claim_dedupe')
    fetchMock.mockResolvedValue(jsonResponse(200, { apiKey: 'actora_dedupe_key', email: 'b@example.com' }))

    render(<ClaimPage />)
    expect(await screen.findByText('actora_dedupe_key')).toBeTruthy()

    render(<ClaimPage />)
    await waitFor(() => {
      expect(screen.getAllByText('actora_dedupe_key')).toHaveLength(2)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
