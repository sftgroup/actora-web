// ---------------------------------------------------------------------------
// Actora — useAgentTransfer
// ---------------------------------------------------------------------------
// canonical IdentityRegistry 是标准 ERC-721，agent NFT 可直接转让（O1）。
// 语义要点：
//   - 转移后 `agentWallet` 由合约自动清空 → 新 owner 必须重新走 EIP-712 重绑
//     （/user/agent-wallets），否则上架与自动续订都会被拒；
//   - 声誉、订阅、A2A 任务都绑 agentId，随 NFT 一并转移；
//   - 用 `safeTransferFrom`：接收方若是合约但未实现 IERC721Receiver 会 revert，
//     避免误转到不支持 NFT 的合约而永久锁死。
// 校验全部在发交易前完成（recipient 合法性、当前 owner、自转），并读取链上
// 最新 owner 而不是相信页面缓存。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { isAddress, type Address, type Hex } from 'viem'
import { IDENTITY_REGISTRY_CANONICAL_ABI } from '@/abis/IdentityRegistryCanonical'
import {
  CHAIN_ID_BY_CHAIN,
  canonicalIdentityRegistryFor,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'
import { useContractTx } from './useContractTx'
import { parseAgentId } from './useAgentWalletRebind'

export interface AgentTransferState {
  agentId: bigint | null
  registry: Address
  chainId: number
  /** 链上最新 owner（读取失败时为 null）。 */
  owner: Address | null
  isLoading: boolean
  isTransferring: boolean
  error: string | null
  transactionHash: Hex | undefined
  isConfirming: boolean
  isConfirmed: boolean
  refetch: () => Promise<void>
  /** 把 agent NFT 转给 `recipient`（调用者必须是当前 owner）。 */
  transferTo: (recipient: string) => Promise<Hex>
}

export function useAgentTransfer(
  agentIdInput: string | number | bigint | null | undefined,
  chain: SubscriptionChainKey,
): AgentTransferState {
  const agentId = parseAgentId(agentIdInput)
  const registry = canonicalIdentityRegistryFor(chain)
  const chainId = CHAIN_ID_BY_CHAIN[chain]

  const { address } = useAccount()
  const publicClient = usePublicClient({ chainId })
  const { writeContractAsync } = useWriteContract()
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  const [owner, setOwner] = useState<Address | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isTransferring, setIsTransferring] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!publicClient || agentId === null) {
      setOwner(null)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const currentOwner = (await publicClient.readContract({
        address: registry,
        abi: IDENTITY_REGISTRY_CANONICAL_ABI,
        functionName: 'ownerOf',
        args: [agentId],
      })) as Address
      setOwner(currentOwner)
    } catch {
      // 不存在的 tokenId 会让 ownerOf revert —— 视为「查无此 agent」
      setOwner(null)
      setError('agentNotFound')
    } finally {
      setIsLoading(false)
    }
  }, [publicClient, registry, agentId])

  useEffect(() => {
    void refetch()
  }, [refetch, isConfirmed])

  const transferTo = useCallback(
    async (recipient: string): Promise<Hex> => {
      setIsTransferring(true)
      setError(null)
      try {
        if (agentId === null) throw new Error('invalidAgentId')
        if (!publicClient) throw new Error('walletNotConnected')
        if (!address) throw new Error('walletNotConnected')
        const to = String(recipient ?? '').trim()
        if (!isAddress(to)) throw new Error('invalidRecipient')

        // 以链上最新 owner 为准：页面缓存可能滞后于 NFT 转移
        let currentOwner: Address
        try {
          currentOwner = (await publicClient.readContract({
            address: registry,
            abi: IDENTITY_REGISTRY_CANONICAL_ABI,
            functionName: 'ownerOf',
            args: [agentId],
          })) as Address
        } catch {
          throw new Error('agentNotFound')
        }
        if (currentOwner.toLowerCase() !== address.toLowerCase()) throw new Error('notOwner')
        if (to.toLowerCase() === currentOwner.toLowerCase()) throw new Error('selfTransfer')

        const hash = await writeContractAsync({
          address: registry,
          abi: IDENTITY_REGISTRY_CANONICAL_ABI,
          functionName: 'safeTransferFrom',
          args: [currentOwner, to as Address, agentId],
          chainId,
        })
        setTransactionHash(hash)
        return hash
      } catch (err) {
        // 错误码交由调用方映射 i18n；不在此处 setState，避免与 reject 时序耦合
        throw err
      } finally {
        setIsTransferring(false)
      }
    },
    [agentId, publicClient, address, registry, writeContractAsync, chainId, setTransactionHash],
  )

  return {
    agentId,
    registry,
    chainId,
    owner,
    isLoading,
    isTransferring,
    error,
    transactionHash,
    isConfirming,
    isConfirmed,
    refetch,
    transferTo,
  }
}
