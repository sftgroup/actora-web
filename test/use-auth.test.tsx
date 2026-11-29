// ---------------------------------------------------------------------------
// Actora — AuthProvider / useAuth 单测
// ---------------------------------------------------------------------------
// 覆盖设计文档 §7 的鉴权用例：
//   - 同地址并发 signIn 只发一次 challenge（I5）；
//   - token 信封恢复：不弹签名；
//   - 401 → 自动重签一次并重放；
//   - 重放仍 401 → 登出，不进入死循环。
// mock：wagmi（useAccount/useWalletClient）；fetch 按 URL 路由。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import React from 'react'

const ADDRESS = '0x1111111111111111111111111111111111111111' as `0x${string}`

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  signMessage: vi.fn(async (_args: { message: string }) => '0xsig'),
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: state.address, isConnected: true }),
  useWalletClient: () => ({
    data: {
      account: { address: state.address },
      signMessage: state.signMessage,
    },
  }),
}))

import { AuthProvider } from '@/components/providers/AuthProvider'
import { useAuth } from '@/hooks/useAuth'
import { gatewayTokenKey } from '@/lib/gateway-token'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
)

const TENANT = { id: 't1', wallet_address: ADDRESS, status: 'active', kind: 'user' }
const ME = {
  tenant: TENANT,
  plan: null,
  own_keys: [],
  usage_today: { total_tokens: 0, total_tool_calls: 0 },
}

const ok = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

/** 默认网关桩：challenge / verify / tenant-me 全通（challenge 含 SIWE-lite 消息）。 */
function defaultRoutes() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/auth/challenge')) {
      return ok({
        challenge: 'actora:auth:1:n1',
        message: 'localhost:3000 wants you to sign in with your Ethereum account:\n0x1111111111111111111111111111111111111111\n\n...\n\nNonce: n1',
        timestamp: 1,
        nonce: 'n1',
      })
    }
    if (url.includes('/auth/verify')) {
      return ok({ access_token: 'tok-new', expires_in: 3600, tenant: TENANT })
    }
    if (url.includes('/tenant/me')) return ok(ME)
    return ok({})
  })
}

let fetchMock: ReturnType<typeof defaultRoutes>

beforeEach(() => {
  localStorage.clear()
  state.signMessage.mockClear()
  fetchMock = defaultRoutes()
  vi.stubGlobal('fetch', fetchMock)
})

describe('AuthProvider 登录', () => {
  it('同地址并发 signIn 只发一次 challenge，且都拿到同一 token', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })

    const [a, b] = await Promise.all([
      result.current.signIn(),
      result.current.signIn(),
    ])

    expect(a).toBe('tok-new')
    expect(b).toBe('tok-new')
    const challengeCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/auth/challenge'))
    expect(challengeCalls).toHaveLength(1)
    expect(state.signMessage).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(result.current.status).toBe('authenticated'))
    expect(result.current.context?.tenant.id).toBe('t1')
  })

  it('签 SIWE-lite 消息并在 verify 时声明 X-Auth-Version: 2', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(await result.current.signIn()).toBe('tok-new')

    const signed = state.signMessage.mock.calls[0]?.[0].message
    expect(signed).toContain('wants you to sign in with your Ethereum account:')
    expect(signed).toContain('Nonce: n1')

    const verifyCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/auth/verify'))
    expect(verifyCall).toBeDefined()
    const headers = new Headers(verifyCall![1]?.headers)
    expect(headers.get('X-Auth-Version')).toBe('2')
  })

  it('本地信封未过期 → 恢复会话不弹签名，只补一次 tenant 上下文', async () => {
    localStorage.setItem(
      gatewayTokenKey(ADDRESS),
      JSON.stringify({ v: 1, token: 'tok-stored', address: ADDRESS, exp: Date.now() + 3600_000 }),
    )

    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.token).toBe('tok-stored'))

    expect(await result.current.signIn()).toBe('tok-stored')
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/auth/challenge'))).toBe(false)
    expect(result.current.isNew).toBe(false)
  })

  it('authFetch 遇 401 → 重签一次并重放（带新 token）', async () => {
    let protectedCalls = 0
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/auth/challenge')) {
        return ok({ challenge: 'actora:auth:2:n2', timestamp: 2, nonce: 'n2' })
      }
      if (url.includes('/auth/verify')) {
        return ok({ access_token: 'tok-fresh', expires_in: 3600, tenant: TENANT })
      }
      if (url.includes('/tenant/me')) return ok(ME)
      if (url.includes('/protected')) {
        protectedCalls += 1
        const auth = new Headers(init?.headers).get('Authorization')
        return auth === 'Bearer tok-fresh' ? ok({ done: true }) : ok({ error: 'expired' }, 401)
      }
      return ok({})
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useAuth(), { wrapper })
    const res = await result.current.authFetch('/protected')

    expect(res.status).toBe(200)
    expect(protectedCalls).toBe(2)
    await waitFor(() => expect(result.current.token).toBe('tok-fresh'))
  })

  it('重放仍 401 → 登出，不无限重放', async () => {
    let protectedCalls = 0
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/challenge')) {
        return ok({ challenge: 'actora:auth:3:n3', timestamp: 3, nonce: 'n3' })
      }
      if (url.includes('/auth/verify')) {
        return ok({ access_token: 'tok-bad', expires_in: 3600, tenant: TENANT })
      }
      if (url.includes('/tenant/me')) return ok({ error: 'expired' }, 401)
      if (url.includes('/protected')) {
        protectedCalls += 1
        return ok({ error: 'expired' }, 401)
      }
      return ok({})
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useAuth(), { wrapper })
    const res = await result.current.authFetch('/protected')

    expect(res.status).toBe(401)
    expect(protectedCalls).toBe(2)
    await waitFor(() => expect(result.current.status).toBe('idle'))
    expect(result.current.token).toBeNull()
  })
})
