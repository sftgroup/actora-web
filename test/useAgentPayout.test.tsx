// ---------------------------------------------------------------------------
// Actora — useAgentPayout 单测（072）
// ---------------------------------------------------------------------------
// 口径：
//   1. 公开读：source 透传（configured / owner / platform）；
//   2. 写：地址转小写；null = 撤回收款意图（不是「不填」）；
//   3. 无登录态不发请求；后端错误码原样抛出供页面映射；
//   4. agentId 允许负数（自营 agent chain='central'）。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const fetchMock = vi.hoisted(() => vi.fn())
const fetchAuthedMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/gateway', () => ({
  gatewayFetch: (...args: unknown[]) => fetchMock(...args),
  gatewayFetchAuthed: (...args: unknown[]) => fetchAuthedMock(...args),
}))

import { useAgentPayout, parsePayoutAgentId, AgentPayoutError } from '@/hooks/useAgentPayout'

function jsonRes(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

const ADDRESS = '0x1111111111111111111111111111111111111111'

beforeEach(() => {
  fetchMock.mockReset()
  fetchAuthedMock.mockReset()
  fetchMock.mockResolvedValue(
    jsonRes({ chain: 'bsc', agentId: 7, payoutAddress: ADDRESS, payTo: ADDRESS, source: 'configured' }),
  )
})

describe('parsePayoutAgentId', () => {
  it('允许负数（自营 agent），拒绝非整数', () => {
    expect(parsePayoutAgentId('7')).toBe(7)
    expect(parsePayoutAgentId('-2')).toBe(-2)
    expect(parsePayoutAgentId('')).toBeNull()
    expect(parsePayoutAgentId('abc')).toBeNull()
    expect(parsePayoutAgentId('1.5')).toBeNull()
  })
})

describe('useAgentPayout — 读', () => {
  it('读取已配置的收款地址', async () => {
    const { result } = renderHook(() => useAgentPayout('bsc', '7', 'token'))

    await waitFor(() => expect(result.current.payout?.source).toBe('configured'))
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/agents/bsc/7/payout')
    expect(result.current.payout?.payTo).toBe(ADDRESS)
  })

  it('owner 兜底与平台代收如实透传', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonRes({ chain: 'bsc', agentId: 7, payoutAddress: ADDRESS, payTo: ADDRESS, source: 'owner' }),
    )
    const ownerCase = renderHook(() => useAgentPayout('bsc', '7', null))
    await waitFor(() => expect(ownerCase.result.current.payout?.source).toBe('owner'))

    fetchMock.mockResolvedValueOnce(
      jsonRes({ chain: 'central', agentId: -2, payoutAddress: null, payTo: ADDRESS, source: 'platform' }),
    )
    const centralCase = renderHook(() => useAgentPayout('bsc', '-2', null))
    await waitFor(() => expect(centralCase.result.current.payout?.source).toBe('platform'))
    expect(centralCase.result.current.payout?.payoutAddress).toBeNull()
  })

  it('agentId 非法 → 不发请求', async () => {
    renderHook(() => useAgentPayout('bsc', 'abc', 'token'))
    await act(async () => {})
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useAgentPayout — 写', () => {
  it('保存时地址转小写并 PUT', async () => {
    fetchAuthedMock.mockResolvedValue(
      jsonRes({ chain: 'bsc', agentId: 7, payoutAddress: ADDRESS, payTo: ADDRESS, source: 'configured' }),
    )
    const { result } = renderHook(() => useAgentPayout('bsc', '7', 'token'))
    await waitFor(() => expect(result.current.payout).not.toBeNull())

    await act(async () => {
      await result.current.save('  0xABCDEF0000000000000000000000000000000001 ')
    })

    expect(fetchAuthedMock).toHaveBeenCalledWith('/api/v1/agents/bsc/7/payout', {
      method: 'PUT',
      token: 'token',
      body: { payoutAddress: '0xabcdef0000000000000000000000000000000001' },
    })
  })

  it('清除 = 显式传 null（撤回收款意图）', async () => {
    fetchAuthedMock.mockResolvedValue(jsonRes({ chain: 'bsc', agentId: 7, payoutAddress: null }))
    const { result } = renderHook(() => useAgentPayout('bsc', '7', 'token'))
    await waitFor(() => expect(result.current.payout).not.toBeNull())

    await act(async () => {
      await result.current.save(null)
    })

    const [, init] = fetchAuthedMock.mock.calls[0]
    expect((init as { body: { payoutAddress: unknown } }).body.payoutAddress).toBeNull()
    expect(result.current.payout?.payoutAddress).toBeNull()
  })

  it('未登录 → UNAUTHORIZED，不发请求', async () => {
    const { result } = renderHook(() => useAgentPayout('bsc', '7', null))
    await waitFor(() => expect(result.current.payout).not.toBeNull())

    await act(async () => {
      await expect(result.current.save(ADDRESS)).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    })
    expect(fetchAuthedMock).not.toHaveBeenCalled()
    expect(result.current.error).toBe('UNAUTHORIZED')
  })

  it('后端错误码原样抛出（NOT_OWNER / INVALID_PAYOUT_ADDRESS）', async () => {
    fetchAuthedMock.mockResolvedValueOnce(jsonRes({ error: 'NOT_OWNER' }, 403))
    const { result } = renderHook(() => useAgentPayout('bsc', '7', 'token'))
    await waitFor(() => expect(result.current.payout).not.toBeNull())

    await act(async () => {
      await expect(result.current.save(ADDRESS)).rejects.toBeInstanceOf(AgentPayoutError)
    })
    expect(result.current.error).toBe('NOT_OWNER')

    fetchAuthedMock.mockResolvedValueOnce(jsonRes({ error: 'INVALID_PAYOUT_ADDRESS' }, 400))
    await act(async () => {
      await expect(result.current.save('0xbad')).rejects.toMatchObject({
        code: 'INVALID_PAYOUT_ADDRESS',
        status: 400,
      })
    })
  })
})
