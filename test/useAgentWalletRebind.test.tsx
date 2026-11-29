// ---------------------------------------------------------------------------
// Actora — useAgentWalletRebind 单测
// ---------------------------------------------------------------------------
// 覆盖 P1.9 的关键口径：
//   1. agentWallet 为空 → needsRebind；
//   2. 绑定必须由「目标钱包」签名，且 EIP-712 domain/message 与合约一致；
//   3. 写交易必须带目标链 chainId（否则会在错链发交易）；
//   4. 非 owner / 用错钱包签名时拒绝，不发交易。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const ZERO = '0x0000000000000000000000000000000000000000'
const OWNER = '0x1111111111111111111111111111111111111111' as `0x${string}`
const OTHER = '0x2222222222222222222222222222222222222222' as `0x${string}`
const SIG = ('0x' + 'cd'.repeat(65)) as `0x${string}`
const TX = ('0x' + 'ab'.repeat(32)) as `0x${string}`
const BLOCK_TS = 1_700_000_000n

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  owner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  agentWallet: '0x0000000000000000000000000000000000000000' as `0x${string}`,
  writeContractAsync: vi.fn(),
  switchChain: vi.fn(),
  signTypedData: vi.fn(),
  publicClient: {} as any,
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ address: state.address, isConnected: true }),
  usePublicClient: () => state.publicClient,
  useWriteContract: () => ({ mutateAsync: state.writeContractAsync }),
  useWaitForTransactionReceipt: () => ({ isLoading: false, isSuccess: false, data: undefined }),
  useConfig: () => ({}),
}))

vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: state.address, isConnected: true }),
  getChainId: () => 56,
  switchChain: state.switchChain,
  // EIP-712 签名由目标链的 wallet client 产生（写前已由 useEnsureChain 校正网络）
  getWalletClient: async () => ({ signTypedData: state.signTypedData }),
}))

import { useAgentWalletRebind, isWalletBound, parseAgentId } from '@/hooks/useAgentWalletRebind'
import { CHAIN_ID_BY_CHAIN, CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS } from '@/lib/contract-addresses'

beforeEach(() => {
  state.address = OWNER
  state.owner = OWNER
  state.agentWallet = ZERO as `0x${string}`
  state.signTypedData.mockReset()
  state.signTypedData.mockImplementation(async () => SIG)
  state.writeContractAsync.mockReset()
  state.writeContractAsync.mockImplementation(async () => TX)
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
  state.publicClient = {
    getBlock: vi.fn(async () => ({ timestamp: BLOCK_TS })),
    readContract: vi.fn(async ({ functionName }: { functionName: string }) => {
      if (functionName === 'ownerOf') return state.owner
      if (functionName === 'getAgentWallet') return state.agentWallet
      return undefined
    }),
  }
})

describe('parseAgentId / isWalletBound', () => {
  it('只接受非负整数串', () => {
    expect(parseAgentId('12')).toBe(BigInt(12))
    expect(parseAgentId(0)).toBe(BigInt(0))
    expect(parseAgentId('')).toBeNull()
    expect(parseAgentId('abc')).toBeNull()
    expect(parseAgentId('-1')).toBeNull()
    expect(parseAgentId('1.5')).toBeNull()
  })

  it('agentWallet 等于 owner 才算已绑定（0x0 不算）', () => {
    expect(isWalletBound(OWNER, OWNER)).toBe(true)
    expect(isWalletBound(OWNER, ZERO as `0x${string}`)).toBe(false)
    expect(isWalletBound(OWNER, OTHER)).toBe(false)
    expect(isWalletBound(null, OWNER)).toBe(false)
  })
})

describe('useAgentWalletRebind', () => {
  it('读到 owner 与空 agentWallet → needsRebind=true', async () => {
    const { result } = renderHook(() => useAgentWalletRebind('7', 'bsc'))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.owner).toBe(OWNER)
    expect(result.current.agentWallet).toBeNull()
    expect(result.current.needsRebind).toBe(true)
  })

  it('bindToOwner：按合约域签 EIP-712，并带 BSC chainId 发 setAgentWallet', async () => {
    const { result } = renderHook(() => useAgentWalletRebind('7', 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OWNER))

    await result.current.bindToOwner()

    expect(state.signTypedData).toHaveBeenCalledWith(expect.objectContaining({
      account: OWNER,
      domain: {
        name: 'ERC8004IdentityRegistry',
        version: '1',
        chainId: CHAIN_ID_BY_CHAIN.bsc,
        verifyingContract: CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS,
      },
      primaryType: 'AgentWalletSet',
      message: expect.objectContaining({
        agentId: BigInt(7),
        newWallet: OWNER,
        owner: OWNER,
        // deadline 由链上时间推导，且必须在合约 5 分钟上限内
        deadline: BLOCK_TS + BigInt(270),
      }),
    }))

    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS,
      chainId: CHAIN_ID_BY_CHAIN.bsc,
      functionName: 'setAgentWallet',
      args: [BigInt(7), OWNER, BLOCK_TS + BigInt(270), SIG],
    }))
  })

  it('bindTo(其他地址) → 拒绝（ERC-1271 需目标钱包自己签名）', async () => {
    const { result } = renderHook(() => useAgentWalletRebind('7', 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OWNER))

    await expect(result.current.bindTo(OTHER)).rejects.toThrow('mustSignWithNewWallet')
    expect(state.signTypedData).not.toHaveBeenCalled()
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })

  it('非 owner 发起 → 拒绝，不发交易', async () => {
    state.owner = OTHER
    const { result } = renderHook(() => useAgentWalletRebind('7', 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OTHER))

    await expect(result.current.bindToOwner()).rejects.toThrow('notOwner')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })
})
