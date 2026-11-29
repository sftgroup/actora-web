// ---------------------------------------------------------------------------
// Actora — useUserSubscriptions 多链路由单测
// ---------------------------------------------------------------------------
// processPayment / cancelSubscription 必须把写操作路由到订阅所在链：
// 地址取 CHAIN_CONTRACTS[chain].subscriptionManager，且 writeContract 带 chainId，
// 否则 BSC/ETH/Base 订阅会用错链的合约地址签名（必然失败）。
// mock：wagmi（useAccount/usePublicClient/useWriteContract/useConfig）+ wagmi/actions
// （getAccount/getChainId/switchChain，对应 useEnsureChain 的写前切链）；
// react-query 用真实实现 + Provider。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'

const ZERO = '0x0000000000000000000000000000000000000000'

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  writeContractAsync: vi.fn(),
  switchChain: vi.fn(),
  chainId: 56,
  publicClient: { readContract: vi.fn() } as any,
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: state.address, isConnected: true }),
  usePublicClient: () => state.publicClient,
  useWriteContract: () => ({ mutateAsync: state.writeContractAsync }),
  useConfig: () => ({}),
}))

vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: state.address, isConnected: true }),
  getChainId: () => state.chainId,
  switchChain: state.switchChain,
}))

import { useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN } from '@/lib/contract-addresses'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

beforeEach(() => {
  state.writeContractAsync.mockReset()
  state.writeContractAsync.mockImplementation(async () => '0x' + 'ab'.repeat(32))
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
  state.chainId = CHAIN_ID_BY_CHAIN.bsc
  state.publicClient.readContract.mockReset()
  state.publicClient.readContract.mockImplementation(async () => [])
  // 默认拦截链下台账请求（返回 not-ok → 按空处理），避免测试里出现真实网络请求噪音。
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })) as any)
})

describe('processPayment / cancelSubscription 按链路由', () => {
  it('processPayment(chain="bsc") → BSC SubscriptionManager + chainId 56（原生币计划带 value）', async () => {
    const { result } = renderHook(() => useUserSubscriptions(), { wrapper })
    await result.current.processPayment(
      10,
      { token: ZERO, price: BigInt('1000') } as any,
      'bsc',
    )
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CHAIN_CONTRACTS.bsc.subscriptionManager,
      chainId: CHAIN_ID_BY_CHAIN.bsc,
      functionName: 'processPayment',
      args: [BigInt(10)],
      value: BigInt('1000'),
    }))
  })

  it('cancelSubscription(chain="base") → Base SubscriptionManager + chainId 8453', async () => {
    const { result } = renderHook(() => useUserSubscriptions(), { wrapper })
    await result.current.cancelSubscription(7, 'base')
    // 钱包初始在 BSC → 写前必须切到 Base 一次，交易仍显式带目标 chainId
    expect(state.switchChain).toHaveBeenCalledWith({}, { chainId: CHAIN_ID_BY_CHAIN.base })
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CHAIN_CONTRACTS.base.subscriptionManager,
      chainId: CHAIN_ID_BY_CHAIN.base,
      functionName: 'cancelSubscription',
      args: [BigInt(7)],
    }))
  })

  it('不传 chain → 回退默认对外链 BSC', async () => {
    const { result } = renderHook(() => useUserSubscriptions(), { wrapper })
    await result.current.processPayment(1)
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CHAIN_CONTRACTS.bsc.subscriptionManager,
      chainId: CHAIN_ID_BY_CHAIN.bsc,
    }))
  })
})

// 链下台账（中心化 Agent / Stripe 法币 / x402 周期）链上读不到，必须从网关
// `/api/v1/fiat/subscriptions` 合并进用户订阅列表（Dashboard 才能展示）。
describe('链下订阅（fiat / x402）合并', () => {
  it('映射为 source=offchain，法币带 amountCents、x402 无金额，均按 status/expires_at 判定活跃', async () => {
    const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString()
    const rows = [
      // Stripe 法币：活跃、30 天到期、实付 1200 美分
      { id: 5, agent_id: -3, plan_id: 2, provider: 'stripe', provider_sub_id: 'cs_1', status: 'active', currency: 'usd', amount_cents: 1200, period: 'month', starts_at: iso(0), expires_at: iso(30 * 86400_000), created_at: iso(0), updated_at: iso(0) },
      // x402 周期：活跃、无到期时间（不过期）、无美分金额
      { id: 9, agent_id: -4, plan_id: 1, provider: 'x402', provider_sub_id: '0xdead', status: 'active', currency: 'usd', amount_cents: null, period: 'month', starts_at: iso(0), expires_at: null, created_at: iso(0), updated_at: iso(0) },
      // 已取消：应落到 expired 分组
      { id: 12, agent_id: -5, plan_id: 1, provider: 'stripe', provider_sub_id: 'cs_2', status: 'cancelled', currency: 'usd', amount_cents: 500, period: 'month', starts_at: iso(-30 * 86400_000), expires_at: iso(86400_000), created_at: iso(-30 * 86400_000), updated_at: iso(-30 * 86400_000) },
    ]
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ subscriptions: rows }) })) as any
    vi.stubGlobal('fetch', fetchMock)
    const localClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const localWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={localClient}>{children}</QueryClientProvider>
    )
    try {
      const { result } = renderHook(() => useUserSubscriptions(), { wrapper: localWrapper })
      await waitFor(() => expect(result.current.isLoading).toBe(false))

      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v1/fiat/subscriptions?subscriber='))
      const off = (result.current.subscriptions ?? []).filter(s => s.source === 'offchain')
      expect(off).toHaveLength(3)
      expect(off[0]).toMatchObject({ provider: 'stripe', amountCents: 1200, currency: 'usd', isActive: true, agentId: BigInt(-3) })
      expect(off[1]).toMatchObject({ provider: 'x402', isActive: true, agentId: BigInt(-4) })
      expect(off[1].amountCents).toBeUndefined()
      expect(off[2]).toMatchObject({ provider: 'stripe', isActive: false, agentId: BigInt(-5) })
    } finally {
      vi.unstubAllGlobals()
      localClient.clear()
    }
  })
})
