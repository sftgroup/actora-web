// ---------------------------------------------------------------------------
// Actora — useGiveFeedback 单测
// ---------------------------------------------------------------------------
// 覆盖 P3.1 关键口径：
//   1) rating 1–5 → value = rating×20、valueDecimals = 0、tag1='user-review'；
//   2) comment 参与 feedbackHash；空 comment 使用 bytes32 零哈希；
//   3) 写交易必须带目标链 chainId；
//   4) 未连接 → 拒绝且不发交易；错链 → 写前切链一次，拒绝切链 → userRejected。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { keccak256, toBytes, type Hex } from 'viem'

const OWNER = '0x1111111111111111111111111111111111111111' as `0x${string}`
const TX = ('0x' + 'ab'.repeat(32)) as Hex
const ZERO_HASH = `0x${'0'.repeat(64)}` as Hex

const state = vi.hoisted(() => ({
  address: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  isConnected: true,
  chainId: 56 as number | undefined,
  writeContractAsync: vi.fn(),
  switchChain: vi.fn(),
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({
    address: state.address,
    isConnected: state.isConnected,
    chainId: state.chainId,
  }),
  useWriteContract: () => ({ mutateAsync: state.writeContractAsync }),
  useWaitForTransactionReceipt: () => ({ isLoading: false, isSuccess: false, data: undefined }),
  useConfig: () => ({}),
}))

vi.mock('wagmi/actions', () => ({
  getAccount: () => ({ address: state.address, isConnected: state.isConnected }),
  getChainId: () => state.chainId,
  switchChain: state.switchChain,
}))

import { useGiveFeedback } from '@/hooks/useGiveFeedback'
import {
  CANONICAL_REPUTATION_REGISTRY_ADDRESS,
  CHAIN_ID_BY_CHAIN,
} from '@/lib/contract-addresses'

beforeEach(() => {
  state.address = OWNER
  state.isConnected = true
  state.chainId = CHAIN_ID_BY_CHAIN.bsc
  state.writeContractAsync.mockReset()
  state.writeContractAsync.mockImplementation(async () => TX)
  state.switchChain.mockReset()
  state.switchChain.mockImplementation(async () => undefined)
})

describe('useGiveFeedback', () => {
  it('rating=4 + comment → value=80、decimals=0、tag1=user-review、keccak(comment)', async () => {
    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'bsc', agentId: 7, rating: 4, comment: 'great agent' }),
    )

    await act(async () => { await result.current.write() })

    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      address: CANONICAL_REPUTATION_REGISTRY_ADDRESS,
      chainId: CHAIN_ID_BY_CHAIN.bsc,
      functionName: 'giveFeedback',
      args: [
        BigInt(7),
        BigInt(80),
        0,
        'user-review',
        '',
        window.location.origin,
        '',
        keccak256(toBytes('great agent')),
      ],
    }))
    expect(result.current.txHash).toBe(TX)
  })

  it('rating=5 且无 comment → value=100、零哈希、tag2 默认空', async () => {
    state.chainId = CHAIN_ID_BY_CHAIN.base
    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'base', agentId: '12', rating: 5 }),
    )

    await act(async () => { await result.current.write() })

    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      chainId: CHAIN_ID_BY_CHAIN.base,
      args: [
        BigInt(12),
        BigInt(100),
        0,
        'user-review',
        '',
        window.location.origin,
        '',
        ZERO_HASH,
      ],
    }))
  })

  it('未连接钱包 → walletNotConnected，不发交易', async () => {
    state.isConnected = false
    state.address = undefined as unknown as `0x${string}`

    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'bsc', agentId: 7, rating: 5 }),
    )

    await expect(result.current.write()).rejects.toThrow('walletNotConnected')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.error).toBe('walletNotConnected'))
  })

  it('钱包错链 → 写前切到目标链一次后发交易', async () => {
    state.chainId = CHAIN_ID_BY_CHAIN.ethereum

    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'bsc', agentId: 7, rating: 5 }),
    )

    await act(async () => { await result.current.write() })

    expect(state.switchChain).toHaveBeenCalledTimes(1)
    expect(state.switchChain).toHaveBeenCalledWith({}, { chainId: CHAIN_ID_BY_CHAIN.bsc })
    expect(state.writeContractAsync).toHaveBeenCalledWith(expect.objectContaining({
      chainId: CHAIN_ID_BY_CHAIN.bsc,
    }))
  })

  it('钱包错链且用户拒绝切链 → userRejected，不发交易', async () => {
    state.chainId = CHAIN_ID_BY_CHAIN.ethereum
    state.switchChain.mockRejectedValue(
      Object.assign(new Error('User rejected the request'), { code: 4001 }),
    )

    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'bsc', agentId: 7, rating: 5 }),
    )

    await expect(result.current.write()).rejects.toThrow('userRejected')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.error).toBe('userRejected'))
  })

  it('rating 越界 → invalidRating', async () => {
    const { result } = renderHook(() =>
      useGiveFeedback({ chain: 'bsc', agentId: 7, rating: 0 }),
    )

    await expect(result.current.write()).rejects.toThrow('invalidRating')
    expect(state.writeContractAsync).not.toHaveBeenCalled()
  })
})
