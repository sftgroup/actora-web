// ---------------------------------------------------------------------------
// Actora — useUserSubscriptions 多链路由单测
// ---------------------------------------------------------------------------
// processPayment / cancelSubscription 必须把写操作路由到订阅所在链：
// 地址取 CHAIN_CONTRACTS[chain].subscriptionManager，且 writeContract 带 chainId，
// 否则 BSC/ETH/Base 订阅会用 OxaChain 的合约地址签名（必然失败）。
// mock：wagmi（useAccount/usePublicClient/useWriteContract）；react-query 用真实实现 + Provider。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'

const ZERO = '0x0000000000000000000000000000000000000000'

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  writeContractAsync: vi.fn(),
  publicClient: { readContract: vi.fn() } as any,
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: state.address, isConnected: true }),
  usePublicClient: () => state.publicClient,
  useWriteContract: () => ({ writeContractAsync: state.writeContractAsync }),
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
  state.publicClient.readContract.mockReset()
  state.publicClient.readContract.mockImplementation(async () => [])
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
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CHAIN_CONTRACTS.base.subscriptionManager,
      chainId: CHAIN_ID_BY_CHAIN.base,
      functionName: 'cancelSubscription',
      args: [BigInt(7)],
    }))
  })

  it('不传 chain → 回退默认对外链 BSC（OxaChain 已不在对外订阅路径）', async () => {
    const { result } = renderHook(() => useUserSubscriptions(), { wrapper })
    await result.current.processPayment(1)
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CHAIN_CONTRACTS.bsc.subscriptionManager,
      chainId: CHAIN_ID_BY_CHAIN.bsc,
    }))
  })
})
