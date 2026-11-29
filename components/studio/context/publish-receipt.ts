// components/studio/context/publish-receipt.ts — 链上注册回执解析（agentId）
import { decodeEventLog, type PublicClient } from 'viem'
import { IDENTITY_REGISTRY_ABI } from '@/abis/IdentityRegistry'
import { CHAIN_CONTRACTS, type SubscriptionChainKey } from '@/lib/contract-addresses'

/** 从注册交易回执里解出本次 mint 的 agentId（canonical 无 getAgentsByOwner，注册返回 void）。 */
export async function readRegisteredAgentIdFromReceipt(
  publicClient: PublicClient | undefined,
  publishChain: SubscriptionChainKey,
  hash: `0x${string}`,
): Promise<number | null> {
  if (!publicClient) return null
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  const registry = CHAIN_CONTRACTS[publishChain].identityRegistry.toLowerCase()
  let agentId: number | null = null
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== registry) continue
    try {
      const decoded = decodeEventLog({ abi: IDENTITY_REGISTRY_ABI, eventName: 'Registered', data: log.data, topics: log.topics })
      const args = decoded.args as unknown as { agentId?: bigint } | undefined
      if (args?.agentId !== undefined) agentId = Number(args.agentId)
    } catch {
      // 非 Registered 事件（同合约上其它事件），跳过
    }
  }
  return agentId
}
