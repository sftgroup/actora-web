// ---------------------------------------------------------------------------
// Actora — useWebhooks 单测（074）
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const fetchAuthedMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/gateway', () => ({
  gatewayFetch: vi.fn(),
  gatewayFetchAuthed: (...args: unknown[]) => fetchAuthedMock(...args),
}))

import { useWebhooks, WebhookError } from '@/hooks/useWebhooks'

function jsonRes(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

const EP = {
  id: 'w1',
  owner: '0xowner',
  chain: 'bsc',
  agentId: 7,
  url: 'https://example.com/hook',
  events: ['receipt.created'],
  active: true,
  failureCount: 0,
  lastError: '',
  lastSuccessAt: null,
  createdAt: '2026-10-30T00:00:00.000Z',
}

beforeEach(() => {
  fetchAuthedMock.mockReset()
})

describe('useWebhooks', () => {
  it('无登录态不请求列表', async () => {
    const { result } = renderHook(() => useWebhooks(null))
    await act(async () => {})
    expect(fetchAuthedMock).not.toHaveBeenCalled()
    expect(result.current.endpoints).toEqual([])
  })

  it('加载订阅列表并映射字段', async () => {
    fetchAuthedMock.mockResolvedValue(jsonRes({ endpoints: [EP] }))

    const { result } = renderHook(() => useWebhooks('token'))
    await waitFor(() => expect(result.current.endpoints).toHaveLength(1))

    expect(fetchAuthedMock).toHaveBeenCalledWith('/api/v1/webhooks', { token: 'token' })
    expect(result.current.endpoints[0]).toMatchObject({ id: 'w1', chain: 'bsc', agentId: 7, active: true })
  })

  it('创建成功：secret 只保留在 newSecret，不混入列表', async () => {
    fetchAuthedMock
      .mockResolvedValueOnce(jsonRes({ endpoints: [] }))
      .mockResolvedValueOnce(jsonRes({ endpoint: EP, secret: 'whsec_abc' }, 201))

    const { result } = renderHook(() => useWebhooks('token'))
    await waitFor(() => expect(result.current.endpoints).toHaveLength(0))

    await act(async () => {
      await result.current.create({ url: 'https://example.com/hook', events: ['receipt.created'], agentId: 7, chain: 'bsc' })
    })

    expect(result.current.endpoints[0].id).toBe('w1')
    expect(result.current.newSecret).toEqual({ id: 'w1', secret: 'whsec_abc' })
    expect(JSON.stringify(result.current.endpoints)).not.toContain('whsec_abc')

    const [, init] = fetchAuthedMock.mock.calls[1]
    expect((init as { body: unknown }).body).toEqual({
      url: 'https://example.com/hook',
      events: ['receipt.created'],
      chain: 'bsc',
      agentId: 7,
    })
  })

  it('重复地址 → ENDPOINT_EXISTS，列表不变', async () => {
    fetchAuthedMock
      .mockResolvedValueOnce(jsonRes({ endpoints: [] }))
      .mockResolvedValueOnce(jsonRes({ error: 'ENDPOINT_EXISTS' }, 409))

    const { result } = renderHook(() => useWebhooks('token'))
    await waitFor(() => expect(result.current.endpoints).toHaveLength(0))

    await act(async () => {
      await expect(result.current.create({ url: 'https://example.com/hook' })).rejects.toBeInstanceOf(WebhookError)
    })
    expect(result.current.error).toBe('ENDPOINT_EXISTS')
    expect(result.current.endpoints).toHaveLength(0)
  })

  it('撤销后本地标记 active=false（软删）', async () => {
    fetchAuthedMock
      .mockResolvedValueOnce(jsonRes({ endpoints: [EP] }))
      .mockResolvedValueOnce(jsonRes({ ok: true }))

    const { result } = renderHook(() => useWebhooks('token'))
    await waitFor(() => expect(result.current.endpoints).toHaveLength(1))

    await act(async () => {
      await result.current.revoke('w1')
    })

    expect(fetchAuthedMock).toHaveBeenLastCalledWith('/api/v1/webhooks/w1', { method: 'DELETE', token: 'token' })
    expect(result.current.endpoints[0].active).toBe(false)
  })

  it('无登录态创建 / 撤销 → UNAUTHORIZED 且不发请求', async () => {
    const { result } = renderHook(() => useWebhooks(null))
    await act(async () => {})

    await act(async () => {
      await expect(result.current.create({ url: 'https://example.com/hook' })).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      })
      await expect(result.current.revoke('w1')).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    })
    expect(fetchAuthedMock).not.toHaveBeenCalled()
  })
})
