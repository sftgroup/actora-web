// ---------------------------------------------------------------------------
// Actora — useAgentListing.savePricing 单测
// ---------------------------------------------------------------------------
// 口径：只改价走 PUT /agent-listings/:chain/:agentId/pricing（不触发整单上架 /
// 探活）；无登录态不发请求；后端错误码原样抛出供页面映射。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const fetchMock = vi.hoisted(() => vi.fn())
const fetchAuthedMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/gateway', () => ({
  gatewayFetch: (...args: unknown[]) => fetchMock(...args),
  gatewayFetchAuthed: (...args: unknown[]) => fetchAuthedMock(...args),
}))

import { useAgentListing, AgentListingError } from '@/hooks/useAgentListing'

function jsonRes(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

const LISTING = {
  chain: 'bsc',
  agent_id: 7,
  endpoint: 'https://agent.example.com/.well-known/agent.json',
  protocol: 'a2a',
  tags: [],
  pricing_type: null,
  price_wei: null,
  payment_link_url: null,
  visibility: 'public',
  status: 'live',
  probe_result: null,
  probed_at: null,
  retry_after: null,
  created_at: 't1',
  updated_at: 't2',
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchAuthedMock.mockReset()
  fetchMock.mockResolvedValue(jsonRes(LISTING))
})

describe('useAgentListing.savePricing', () => {
  it('只改价：PUT 定价端点并回填新价格', async () => {
    fetchAuthedMock.mockResolvedValue(
      jsonRes({ ok: true, listing: { ...LISTING, pricing_type: 'per_call', price_wei: '5000' } }),
    )

    const { result } = renderHook(() => useAgentListing('bsc', '7', 'token'))
    await waitFor(() => expect(result.current.listing).not.toBeNull())

    await act(async () => {
      await result.current.savePricing({ pricingType: 'per_call', priceWei: '5000' })
    })

    expect(fetchAuthedMock).toHaveBeenCalledWith('/api/v1/agent-listings/bsc/7/pricing', {
      method: 'PUT',
      token: 'token',
      body: { pricingType: 'per_call', priceWei: '5000' },
    })
    expect(result.current.listing?.pricing_type).toBe('per_call')
    expect(result.current.listing?.price_wei).toBe('5000')
  })

  it('未登录 → 抛 UNAUTHORIZED 且不发请求', async () => {
    const { result } = renderHook(() => useAgentListing('bsc', '7', null))
    await waitFor(() => expect(result.current.listing).not.toBeNull())

    let caught: unknown = null
    await act(async () => {
      caught = await result.current.savePricing({ pricingType: 'per_call', priceWei: '5000' }).catch((e) => e)
    })

    expect(caught).toBeInstanceOf(AgentListingError)
    expect((caught as AgentListingError).code).toBe('UNAUTHORIZED')
    expect(fetchAuthedMock).not.toHaveBeenCalled()
  })

  it('后端错误码原样抛出（中心化 409 PRICING_UNSUPPORTED）', async () => {
    fetchAuthedMock.mockResolvedValue(jsonRes({ error: 'PRICING_UNSUPPORTED' }, 409))

    const { result } = renderHook(() => useAgentListing('bsc', '7', 'token'))
    await waitFor(() => expect(result.current.listing).not.toBeNull())

    let caught: unknown = null
    await act(async () => {
      caught = await result.current.savePricing({ pricingType: 'per_call', priceWei: '5000' }).catch((e) => e)
    })

    expect(caught).toMatchObject({ code: 'PRICING_UNSUPPORTED', status: 409 })
    expect(result.current.error).toBe('PRICING_UNSUPPORTED')
  })
})
