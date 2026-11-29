// ---------------------------------------------------------------------------
// Actora — useAgentWalletRebind
// ---------------------------------------------------------------------------
// 迁移 / 新建后把 canonical IdentityRegistry 的 `agentWallet` 重绑到 owner
// （或 owner 明确确认的地址）。合约侧要求（IdentityRegistryUpgradeable）：
//   - 调用者必须是 owner / approvedForAll / approved；
//   - `block.timestamp <= deadline <= block.timestamp + 5 minutes`；
//   - 签名必须由 **newWallet** 产生（ECDSA，或合约钱包经 ERC-1271）。
// 因此本 hook 用 EIP-712 `AgentWalletSet` 让当前连接的钱包签名，并要求
// `newWallet == 当前连接地址`——ERC-1271 路径需要目标合约钱包自己签名，
// 连接中的 EOA 无法代为签署，故不在本 hook 内自动降级。
//
// 上架门控（P2.3）使用同一口径：`getAgentWallet(agentId) == owner`。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAccount, useConfig, usePublicClient } from 'wagmi'
import { getWalletClient } from 'wagmi/actions'
import type { Address, Hex } from 'viem'
import { IDENTITY_REGISTRY_CANONICAL_ABI } from '@/abis/IdentityRegistryCanonical'
import {
  CHAIN_ID_BY_CHAIN,
  ZERO_ADDRESS,
  canonicalIdentityRegistryFor,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'
import { useEnsureChain } from '@/hooks/useEnsureChain'
import { useChainWrite } from '@/hooks/useChainWrite'
import { useContractTx } from './useContractTx'

/** 合约硬上限 5 分钟；留 30s 余量，避免签名后排队导致 deadline 过期。 */
const DEADLINE_AHEAD_SEC = BigInt(4 * 60 + 30)

/** EIP-712 domain（与合约 __EIP712_init("ERC8004IdentityRegistry", "1") 一致）。 */
const WALLET_SET_DOMAIN_NAME = 'ERC8004IdentityRegistry'
const WALLET_SET_DOMAIN_VERSION = '1'

const WALLET_SET_TYPES = {
  AgentWalletSet: [
    { name: 'agentId', type: 'uint256' },
    { name: 'newWallet', type: 'address' },
    { name: 'owner', type: 'address' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const

/** 解析 agentId 输入（空串 / 非数字返回 null，不抛错，便于表单绑定）。 */
export function parseAgentId(input: string | number | bigint | null | undefined): bigint | null {
  if (typeof input === 'bigint') return input >= BigInt(0) ? input : null
  const raw = String(input ?? '').trim()
  if (!raw || !/^\d+$/.test(raw)) return null
  try {
    return BigInt(raw)
  } catch {
    return null
  }
}

/** `agentWallet` 是否已达到上架门槛：等于 owner（0x0 / 不一致都算未达标）。 */
export function isWalletBound(owner: Address | null, agentWallet: Address | null): boolean {
  if (!owner || !agentWallet) return false
  if (agentWallet.toLowerCase() === ZERO_ADDRESS) return false
  return agentWallet.toLowerCase() === owner.toLowerCase()
}

interface AgentWalletRebindState {
  agentId: bigint | null
  registry: Address
  chainId: number
  owner: Address | null
  agentWallet: Address | null
  /** agentWallet 未等于 owner → 不可上架，需要重绑。 */
  needsRebind: boolean
  isLoading: boolean
  isBinding: boolean
  error: string | null
  transactionHash: Hex | undefined
  isConfirming: boolean
  isConfirmed: boolean
  refetch: () => Promise<void>
  /** 绑定到当前连接的钱包（最常见路径：owner 自查自绑）。 */
  bindToOwner: () => Promise<Hex>
  /** 绑定到 owner 确认的另一地址；该地址必须就是当前连接的钱包。 */
  bindTo: (newWallet: Address) => Promise<Hex>
}

export function useAgentWalletRebind(
  agentIdInput: string | number | bigint | null | undefined,
  chain: SubscriptionChainKey,
): AgentWalletRebindState {
  const agentId = parseAgentId(agentIdInput)
  const registry = canonicalIdentityRegistryFor(chain)
  const chainId = CHAIN_ID_BY_CHAIN[chain]

  const { address } = useAccount()
  const publicClient = usePublicClient({ chainId })
  const ensureChain = useEnsureChain()
  const { write } = useChainWrite()
  const config = useConfig()
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  const [owner, setOwner] = useState<Address | null>(null)
  const [agentWallet, setAgentWallet] = useState<Address | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isBinding, setIsBinding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    if (!publicClient || agentId === null) {
      setOwner(null)
      setAgentWallet(null)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const [ownerAddress, wallet] = await Promise.all([
        publicClient.readContract({
          address: registry,
          abi: IDENTITY_REGISTRY_CANONICAL_ABI,
          functionName: 'ownerOf',
          args: [agentId],
        }),
        publicClient.readContract({
          address: registry,
          abi: IDENTITY_REGISTRY_CANONICAL_ABI,
          functionName: 'getAgentWallet',
          args: [agentId],
        }),
      ])
      setOwner(ownerAddress as Address)
      const walletAddress = wallet as Address
      setAgentWallet(walletAddress.toLowerCase() === ZERO_ADDRESS ? null : walletAddress)
    } catch {
      // 不存在的 tokenId 会让 ownerOf revert —— 视为「查无此 agent」，而不是崩溃
      setOwner(null)
      setAgentWallet(null)
      setError('agentNotFound')
    } finally {
      setIsLoading(false)
    }
  }, [publicClient, registry, agentId])

  useEffect(() => {
    void refetch()
  }, [refetch, isConfirmed])

  const bindTo = useCallback(
    async (newWallet: Address): Promise<Hex> => {
      setIsBinding(true)
      setError(null)
      try {
        if (agentId === null) throw new Error('invalidAgentId')
        if (!publicClient || !address) throw new Error('walletNotConnected')
        if (!owner) throw new Error('agentNotFound')

        // 先判 owner 再判 newWallet：否则「非 owner 用自己的地址重绑」会误报 mustSignWithNewWallet
        if (owner.toLowerCase() !== address.toLowerCase()) throw new Error('notOwner')
        if (address.toLowerCase() !== newWallet.toLowerCase()) throw new Error('mustSignWithNewWallet')

        // 签名域的 chainId 必须与交易目标链一致：写前统一校正钱包网络。
        const guard = await ensureChain(chain)
        if (!guard.ok) {
          throw new Error(
            guard.reason === 'not_connected' ? 'walletNotConnected'
              : guard.reason === 'switch_rejected' ? 'userRejected'
                : 'wrongChain',
          )
        }
        const walletClient = await getWalletClient(config, { chainId })
        if (!walletClient) throw new Error('walletNotConnected')

        // deadline 以链上时间为基准：本地时钟偏移不该让交易卡在 expired / too far
        const block = await publicClient.getBlock()
        const deadline = block.timestamp + DEADLINE_AHEAD_SEC

        const signature = await walletClient.signTypedData({
          account: address,
          domain: {
            name: WALLET_SET_DOMAIN_NAME,
            version: WALLET_SET_DOMAIN_VERSION,
            chainId,
            verifyingContract: registry,
          },
          types: WALLET_SET_TYPES,
          primaryType: 'AgentWalletSet',
          message: { agentId, newWallet, owner: address, deadline },
        })

        const hash = await write({
          chain,
          address: registry,
          abi: IDENTITY_REGISTRY_CANONICAL_ABI,
          functionName: 'setAgentWallet',
          args: [agentId, newWallet, deadline, signature],
        })
        setTransactionHash(hash)
        return hash
      } catch (err) {
        // 不写 `error` 状态：调用方按 reject 的 Error.message 做错误码映射，
        // 避免异步 setState 与 reject 的时序耦合（读侧错误仍由 refetch 维护）。
        throw err
      } finally {
        setIsBinding(false)
      }
    },
    [agentId, publicClient, address, owner, chain, registry, ensureChain, config, write, setTransactionHash],
  )

  const bindToOwner = useCallback(async (): Promise<Hex> => {
    if (!owner) throw new Error('agentNotFound')
    return bindTo(owner)
  }, [bindTo, owner])

  return {
    agentId,
    registry,
    chainId,
    owner,
    agentWallet,
    needsRebind: !isWalletBound(owner, agentWallet),
    isLoading,
    isBinding,
    error,
    transactionHash,
    isConfirming,
    isConfirmed,
    refetch,
    bindToOwner,
    bindTo,
  }
}
