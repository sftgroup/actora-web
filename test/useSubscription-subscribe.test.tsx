// ---------------------------------------------------------------------------
// Actora — useSubscription.subscribe 计价币路由单测
// ---------------------------------------------------------------------------
// 计划 payToken 有三种表示：
//   - 链上原生币 = ZERO_ADDRESS
//   - 网关对外表示 = 'native'
//   - 白名单稳定币地址（USDT / USDC）
// 前两种必须走原生币路径（不读 allowance、订阅带 value）；只有稳定币地址才
// 先 approve 再订阅（订阅本身不带 value，合约对 ERC-20 计划要求 msg.value == 0）。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const ZERO = '0x0000000000000000000000000000000000000000'
const USDC_BSC = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d'
const SUBSCRIBER = '0x1111111111111111111111111111111111111111' as `0x${string}`
const TX = '0x' + 'ab'.repeat(32)

const state = vi.hoisted(() => ({
  writeContractAsync: vi.fn(),
  readContract: vi.fn(),
  subscribe: vi.fn(),
  switchChain: vi.fn(),
  walletClient: {
    getAddresses: async () => ['0x1111111111111111111111111111111111111111'],
    writeContract: vi.fn(),
  },
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0x1111111111111111111111111111111111111111', isConnected: true }),
  usePublicClient: () => ({
    readContract: state.readContract,
    waitForTransactionReceipt: async () => ({ status: 'success' }),
  }),
  useWalletClient: () => ({ data: state.walletClient }),
  useWriteContract: () => ({ mutateAsync: state.writeContractAsync, isPending: false, error: null }),
  useWaitForTransactionReceipt: () => ({ isLoading: false, isSuccess: false, data: undefined }),
  useConfig: () => ({}),
}))

vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: '0x1111111111111111111111111111111111111111', isConnected: true }),
  getChainId: () => 56,
  switchChain: state.switchChain,
  // 订阅走目标链的 wallet client（写前已由 useEnsureChain 校正网络）
  getWalletClient: async () => state.walletClient,
}))

vi.mock('@actora/sdk', () => ({
  SubscriptionManager: class {
    subscribe(planId: number, opts: unknown) {
      return state.subscribe(planId, opts)
    }
  },
}))

import { useSubscription } from '@/components/agent/hooks/useSubscription'
import { CHAIN_CONTRACTS } from '@/lib/contract-addresses'

const PRICE = BigInt('5000000') // 5 USDC（6 位）

beforeEach(() => {
  state.writeContractAsync.mockReset()
  state.writeContractAsync.mockImplementation(async () => TX)
  state.readContract.mockReset()
  state.readContract.mockImplementation(async () => BigInt(0))
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
  state.subscribe.mockReset()
  state.subscribe.mockImplementation(async (planId: number) => ({
    txHash: TX,
    subscriptionId: 1,
    agentId: 1,
    subscriber: SUBSCRIBER,
    planId,
  }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })) as any)
})

describe('subscribe 计价币路由', () => {
  it("payToken='native'（网关表示）→ 原生币路径：不读 allowance，订阅带 value", async () => {
    const { result } = renderHook(() => useSubscription())
    await result.current.subscribe(3, PRICE, 'bsc', 'native')

    expect(state.readContract).not.toHaveBeenCalled()
    expect(state.writeContractAsync).not.toHaveBeenCalled()
    expect(state.subscribe).toHaveBeenCalledWith(3, { valueWei: PRICE })
  })

  it('payToken=ZERO_ADDRESS（链上表示）→ 同样走原生币路径', async () => {
    const { result } = renderHook(() => useSubscription())
    await result.current.subscribe(4, PRICE, 'bsc', ZERO)

    expect(state.readContract).not.toHaveBeenCalled()
    expect(state.subscribe).toHaveBeenCalledWith(4, { valueWei: PRICE })
  })

  it('稳定币 allowance 不足 → 先 approve(SubscriptionManager, price) 再订阅（不带 value）', async () => {
    state.readContract.mockImplementation(async () => BigInt(0))
    const { result } = renderHook(() => useSubscription())
    await result.current.subscribe(5, PRICE, 'bsc', USDC_BSC)

    // normalizePayToken 会把地址转小写（与链上/网关两侧表示做等值比较的前提）
    expect(state.readContract).toHaveBeenCalledWith(expect.objectContaining({
      address: USDC_BSC.toLowerCase(),
      functionName: 'allowance',
      args: [SUBSCRIBER, CHAIN_CONTRACTS.bsc.subscriptionManager],
    }))
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: USDC_BSC.toLowerCase(),
      functionName: 'approve',
      args: [CHAIN_CONTRACTS.bsc.subscriptionManager, PRICE],
    }))
    expect(state.subscribe).toHaveBeenCalledWith(5, {})
  })

  it('稳定币 allowance 充足 → 跳过 approve，直接订阅（不带 value）', async () => {
    state.readContract.mockImplementation(async () => PRICE)
    const { result } = renderHook(() => useSubscription())
    await result.current.subscribe(6, PRICE, 'bsc', USDC_BSC)

    expect(state.writeContractAsync).not.toHaveBeenCalled()
    expect(state.subscribe).toHaveBeenCalledWith(6, {})
  })
})
