// ---------------------------------------------------------------------------
// Actora — useAgentTransfer 单测（O1）
// ---------------------------------------------------------------------------
// 覆盖关键口径：
//   1. 用 safeTransferFrom 且参数顺序 [from, to, tokenId] 正确；
//   2. 交易必须带目标链 chainId（否则会在错链发交易）；
//   3. 非 owner / 自转 / 非法地址 → 拒绝且不发交易；
//   4. 不存在的 agentId（ownerOf revert）→ agentNotFound。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const OWNER = '0x1111111111111111111111111111111111111111' as `0x${string}`
const RECIPIENT = '0x2222222222222222222222222222222222222222' as `0x${string}`
const TX = ('0x' + 'ab'.repeat(32)) as `0x${string}`

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  owner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  ownerThrows: false,
  writeContractAsync: vi.fn(),
  switchChain: vi.fn(),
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
}))

import { useAgentTransfer } from '@/hooks/useAgentTransfer'
import { CHAIN_ID_BY_CHAIN } from '@/lib/contract-addresses'

beforeEach(() => {
  state.address = OWNER
  state.owner = OWNER
  state.ownerThrows = false
  state.writeContractAsync.mockReset()
  state.writeContractAsync.mockImplementation(async () => TX)
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
  state.publicClient = {
    readContract: vi.fn(async () => {
      if (state.ownerThrows) throw new Error('reverted')
      return state.owner
    }),
  }
})

describe('useAgentTransfer', () => {
  it('调用 safeTransferFrom：[from=当前 owner, to=接收方, tokenId] + 目标链 chainId', async () => {
    const { result } = renderHook(() => useAgentTransfer(12, 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OWNER))

    const hash = await result.current.transferTo(RECIPIENT)

    expect(hash).toBe(TX)
    expect(state.writeContractAsync).toHaveBeenCalledTimes(1)
    expect(state.writeContractAsync.mock.calls[0][0]).toMatchObject({
      functionName: 'safeTransferFrom',
      args: [OWNER, RECIPIENT, BigInt(12)],
      chainId: CHAIN_ID_BY_CHAIN.bsc,
    })
    await waitFor(() => expect(result.current.transactionHash).toBe(TX))
  })

  it('非 owner 拒绝，且不发交易', async () => {
    state.address = RECIPIENT
    const { result } = renderHook(() => useAgentTransfer(12, 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OWNER))

    await expect(result.current.transferTo('0x3333333333333333333333333333333333333333')).rejects.toThrow('notOwner')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })

  it('自转 / 非法地址都拒绝', async () => {
    const { result } = renderHook(() => useAgentTransfer(12, 'bsc'))
    await waitFor(() => expect(result.current.owner).toBe(OWNER))

    await expect(result.current.transferTo(OWNER)).rejects.toThrow('selfTransfer')
    await expect(result.current.transferTo('0xnot-an-address')).rejects.toThrow('invalidRecipient')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })

  it('未连接钱包 → walletNotConnected', async () => {
    state.address = '' as `0x${string}`
    const { result } = renderHook(() => useAgentTransfer(12, 'bsc'))

    await expect(result.current.transferTo(RECIPIENT)).rejects.toThrow('walletNotConnected')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })

  it('ownerOf revert → agentNotFound，且不发交易', async () => {
    state.ownerThrows = true
    const { result } = renderHook(() => useAgentTransfer(999, 'bsc'))
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    await expect(result.current.transferTo(RECIPIENT)).rejects.toThrow('agentNotFound')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })

  it('agentId 非法 → invalidAgentId', async () => {
    const { result } = renderHook(() => useAgentTransfer('abc', 'bsc'))
    await expect(result.current.transferTo(RECIPIENT)).rejects.toThrow('invalidAgentId')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })
})
