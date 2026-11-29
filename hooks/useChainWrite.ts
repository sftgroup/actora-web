// ---------------------------------------------------------------------------
// Actora — useChainWrite
// ---------------------------------------------------------------------------
// 合约写操作的统一入口：先过 useEnsureChain（保证 钱包网络 === 业务链），
// 再发起 writeContract。业务链由调用方显式传入，禁止依赖“钱包当前链”隐式推断。
// 失败时抛出 ChainWriteError，携带 reason 供调用方映射 i18n / 错误码。
// ---------------------------------------------------------------------------
'use client'

import { useCallback } from 'react'
import { useWriteContract } from 'wagmi'
import type { Abi, Hex } from 'viem'
import { CHAIN_ID_BY_CHAIN, type SubscriptionChainKey } from '@/lib/contract-addresses'
import { useEnsureChain, type ChainGuardFailure } from './useEnsureChain'

export class ChainWriteError extends Error {
  readonly reason: ChainGuardFailure

  constructor(reason: ChainGuardFailure, code: string) {
    super(code)
    this.name = 'ChainWriteError'
    this.reason = reason
  }
}

export interface ChainWriteParams {
  /** 业务链：交易将被发送到这条链。 */
  chain: SubscriptionChainKey
  address: `0x${string}`
  abi: Abi
  functionName: string
  args?: readonly unknown[]
  value?: bigint
}

export function useChainWrite(): { write: (params: ChainWriteParams) => Promise<Hex> } {
  const ensureChain = useEnsureChain()
  const { mutateAsync: writeContractAsync } = useWriteContract()

  const write = useCallback(async (params: ChainWriteParams): Promise<Hex> => {
    const guard = await ensureChain(params.chain)
    if (!guard.ok) throw new ChainWriteError(guard.reason, guard.message)

    const request = {
      chainId: CHAIN_ID_BY_CHAIN[params.chain],
      address: params.address,
      abi: params.abi,
      functionName: params.functionName,
      args: params.args,
      value: params.value,
    } as unknown as Parameters<typeof writeContractAsync>[0]

    return writeContractAsync(request)
  }, [ensureChain, writeContractAsync])

  return { write }
}
