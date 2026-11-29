// ---------------------------------------------------------------------------
// Actora — useAgentClaim 单测
// ---------------------------------------------------------------------------
// 覆盖 P2.6 认领链路：
//   1) challenge → personal_sign → claim 成功；
//   2) 挑战失败（非 owner）时不弹签名、不发 claim；
//   3) 用户拒绝签名 → USER_REJECTED。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const OWNER = '0x1111111111111111111111111111111111111111' as `0x${string}`
const NONCE = 'a'.repeat(64)
const MESSAGE = `Actora Agent Claim\nchain: bsc\nagentId: 7\nowner: ${OWNER}\nnonce: ${NONCE}\nexpiresAt: 2030-01-01T00:00:00.000Z`
const SIG = ('0x' + 'cd'.repeat(65)) as `0x${string}`

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  isConnected: true,
  chainId: 56,
  switchChain: vi.fn(),
  signMessage: vi.fn(),
  claimed: false,
  challengeStatus: 200,
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: state.address, isConnected: state.isConnected }),
  useConfig: () => ({}),
}))

vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: state.address, isConnected: state.isConnected }),
  getChainId: () => state.chainId,
  switchChain: state.switchChain,
  // 认领签名走目标链的 wallet client（写前已由 useEnsureChain 校正网络）
  getWalletClient: async () => ({ signMessage: state.signMessage }),
}))

import { useAgentClaim } from '@/hooks/useAgentClaim'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  const method = init?.method ?? 'GET'

  if (url.includes('/api/v1/agent-claims/challenge') && method === 'POST') {
    if (state.challengeStatus !== 200) {
      return jsonResponse({ error: 'NOT_OWNER', message: 'owner mismatch' }, state.challengeStatus)
    }
    return jsonResponse({ nonce: NONCE, message: MESSAGE, expiresAt: '2030-01-01T00:00:00.000Z' })
  }

  if (url.includes('/api/v1/agent-claims/claim') && method === 'POST') {
    state.claimed = true
    return jsonResponse({ ok: true })
  }

  if (url.includes('/api/v1/agent-claims/bsc/7')) {
    return jsonResponse({
      chain: 'bsc',
      agentId: 7,
      claimed: state.claimed,
      ownerAddress: state.claimed ? OWNER : null,
      claimedAt: null,
      source: state.claimed ? 'claimed' : null,
    })
  }

  return jsonResponse({ error: 'NOT_FOUND' }, 404)
})

beforeEach(() => {
  state.address = OWNER
  state.isConnected = true
  state.claimed = false
  state.challengeStatus = 200
  state.signMessage.mockReset()
  state.signMessage.mockImplementation(async () => SIG)
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
  fetchMock.mockClear()
  global.fetch = fetchMock as unknown as typeof fetch
})

describe('useAgentClaim', () => {
  it('challenge → 签名 → claim 成功，并刷新为已认领', async () => {
    const { result } = renderHook(() => useAgentClaim('bsc', '7'))
    await waitFor(() => expect(result.current.status?.claimed).toBe(false))

    const out = await result.current.claim()

    expect(out).toEqual({ nonce: NONCE, signature: SIG })

    const challengeCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/challenge'))
    expect(challengeCall).toBeTruthy()
    expect(JSON.parse(String(challengeCall![1]?.body))).toEqual({
      chain: 'bsc',
      agentId: 7,
      ownerAddress: OWNER,
    })

    expect(state.signMessage).toHaveBeenCalledWith({ account: OWNER, message: MESSAGE })

    const claimCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/agent-claims/claim'))
    expect(claimCall).toBeTruthy()
    expect(JSON.parse(String(claimCall![1]?.body))).toEqual({
      chain: 'bsc',
      agentId: 7,
      nonce: NONCE,
      signature: SIG,
    })

    await waitFor(() => expect(result.current.isClaimed).toBe(true))
    expect(result.current.error).toBeNull()
  })

  it('挑战失败（非 owner）→ 返回 NOT_OWNER，不签名、不发 claim', async () => {
    state.challengeStatus = 403
    const { result } = renderHook(() => useAgentClaim('bsc', '7'))
    await waitFor(() => expect(result.current.status).not.toBeNull())

    await expect(result.current.claim()).rejects.toThrow('NOT_OWNER')

    expect(state.signMessage).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/agent-claims/claim'))).toBe(false)
    await waitFor(() => expect(result.current.error).toBe('NOT_OWNER'))
  })

  it('用户拒绝签名 → USER_REJECTED 且不发 claim', async () => {
    state.signMessage.mockRejectedValue(Object.assign(new Error('User rejected the request'), { code: 4001 }))
    const { result } = renderHook(() => useAgentClaim('bsc', '7'))
    await waitFor(() => expect(result.current.status).not.toBeNull())

    await expect(result.current.claim()).rejects.toThrow('USER_REJECTED')

    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/agent-claims/claim'))).toBe(false)
    await waitFor(() => expect(result.current.error).toBe('USER_REJECTED'))
  })
})
