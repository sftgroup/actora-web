// ---------------------------------------------------------------------------
// Actora — useAgentClaim
// ---------------------------------------------------------------------------
// P2.6：Agent 认领（EIP-191 personal_sign）
//   1) POST /api/v1/agent-claims/challenge { chain, agentId, ownerAddress }
//      → { nonce, message, expiresAt }
//   2) 用当前钱包对 message 做 personal_sign（与网关 verifyMessage 对齐）
//   3) POST /api/v1/agent-claims/claim { chain, agentId, nonce, signature }
//   4) GET  /api/v1/agent-claims/:chain/:agentId 查询认领状态
//
// hook 内的 error 统一为可读错误码（页面负责映射 i18n key），
// 不在 Hook 里读 i18n，便于测试与复用。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAccount, useConfig } from 'wagmi'
import { getWalletClient } from 'wagmi/actions'
import { CHAIN_ID_BY_CHAIN, type SubscriptionChainKey } from '@/lib/contract-addresses'
import { useEnsureChain } from '@/hooks/useEnsureChain'
import { gatewayFetch } from '@/lib/gateway'

interface AgentClaimStatus {
  chain: string
  agentId: number
  claimed: boolean
  ownerAddress: string | null
  claimedAt: string | null
  source: string | null
}

interface AgentClaimChallenge {
  nonce: string
  message: string
  expiresAt: string
}

interface AgentClaimResult {
  nonce: string
  signature: `0x${string}`
}

interface UseAgentClaimReturn {
  chain: SubscriptionChainKey
  agentId: number | null
  address: `0x${string}` | undefined
  isConnected: boolean
  status: AgentClaimStatus | null
  isClaimed: boolean
  isLoadingStatus: boolean
  isClaiming: boolean
  error: string | null
  refetchStatus: () => Promise<AgentClaimStatus | null>
  claim: () => Promise<AgentClaimResult>
  clearError: () => void
}

/** 非负整数 agentId（canonical registry 为 0-based）。 */
export function parseClaimAgentId(input: string | number | bigint | null | undefined): number | null {
  if (typeof input === 'bigint') {
    return input >= BigInt(0) && input <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(input) : null
  }
  const raw = String(input ?? '').trim()
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : null
}

function bodyError(body: unknown, status: number): string {
  const code = (body as { error?: unknown } | null)?.error
  return typeof code === 'string' && code ? code : `HTTP_${status}`
}

/** 用户主动拒绝签名（EIP-1193 4001 / 常见钱包文案）。 */
function isUserRejected(err: unknown): boolean {
  const e = err as { code?: number; message?: string; cause?: { code?: number } } | null
  if (!e) return false
  if (e.code === 4001 || e.cause?.code === 4001) return true
  return /user rejected|user denied|rejected the request|denied transaction/i.test(e.message ?? '')
}

export function useAgentClaim(
  chain: SubscriptionChainKey,
  agentIdInput: string | number | bigint | null | undefined,
): UseAgentClaimReturn {
  const agentId = parseClaimAgentId(agentIdInput)
  const chainId = CHAIN_ID_BY_CHAIN[chain]
  const { address, isConnected } = useAccount()
  const ensureChain = useEnsureChain()
  const config = useConfig()

  const [status, setStatus] = useState<AgentClaimStatus | null>(null)
  const [isLoadingStatus, setIsLoadingStatus] = useState(false)
  const [isClaiming, setIsClaiming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refetchStatus = useCallback(async (): Promise<AgentClaimStatus | null> => {
    if (agentId === null) {
      setStatus(null)
      return null
    }
    setIsLoadingStatus(true)
    try {
      const res = await gatewayFetch(`/api/v1/agent-claims/${chain}/${agentId}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(bodyError(body, res.status))
      const parsed = body as AgentClaimStatus
      setStatus(parsed)
      return parsed
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NETWORK')
      setStatus(null)
      return null
    } finally {
      setIsLoadingStatus(false)
    }
  }, [chain, agentId])

  useEffect(() => {
    setError(null)
    void refetchStatus()
  }, [refetchStatus])

  const claim = useCallback(async (): Promise<AgentClaimResult> => {
    setError(null)

    if (agentId === null) {
      setError('INVALID_AGENT_ID')
      throw new Error('INVALID_AGENT_ID')
    }
    if (!isConnected || !address) {
      setError('WALLET_NOT_CONNECTED')
      throw new Error('WALLET_NOT_CONNECTED')
    }

    setIsClaiming(true)
    try {
      // 认领挑战按 chain 维度签发：签名前先把钱包切到目标链，
      // 避免「签的是 BSC 身份、claim 却落在别的链」或直接拿不到 wallet client。
      const guard = await ensureChain(chain)
      if (!guard.ok) {
        throw new Error(
          guard.reason === 'not_connected' ? 'WALLET_NOT_CONNECTED'
            : guard.reason === 'switch_rejected' ? 'USER_REJECTED'
              : 'WRONG_CHAIN',
        )
      }
      let walletClient
      try {
        walletClient = await getWalletClient(config, { chainId })
      } catch {
        throw new Error('WRONG_CHAIN')
      }
      if (!walletClient) throw new Error('WRONG_CHAIN')

      const challengeRes = await gatewayFetch('/api/v1/agent-claims/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain, agentId, ownerAddress: address }),
      })
      const challengeBody = await challengeRes.json().catch(() => ({}))
      if (!challengeRes.ok) throw new Error(bodyError(challengeBody, challengeRes.status))

      const challenge = challengeBody as AgentClaimChallenge
      if (!challenge?.message || !challenge?.nonce) throw new Error('BAD_RESPONSE')

      let signature: `0x${string}`
      try {
        signature = await walletClient.signMessage({ account: address, message: challenge.message })
      } catch (err) {
        throw new Error(isUserRejected(err) ? 'USER_REJECTED' : 'SIGN_FAILED')
      }

      const claimRes = await gatewayFetch('/api/v1/agent-claims/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain, agentId, nonce: challenge.nonce, signature }),
      })
      const claimBody = await claimRes.json().catch(() => ({}))
      if (!claimRes.ok) throw new Error(bodyError(claimBody, claimRes.status))

      setStatus((prev) => ({
        chain,
        agentId,
        claimed: true,
        ownerAddress: address,
        claimedAt: prev?.claimedAt ?? null,
        source: 'claimed',
      }))
      void refetchStatus()
      return { nonce: challenge.nonce, signature }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'INTERNAL')
      throw err
    } finally {
      setIsClaiming(false)
    }
  }, [agentId, isConnected, address, ensureChain, config, chainId, chain, refetchStatus])

  const clearError = useCallback(() => setError(null), [])

  return {
    chain,
    agentId,
    address,
    isConnected,
    status,
    isClaimed: Boolean(status?.claimed),
    isLoadingStatus,
    isClaiming,
    error,
    refetchStatus,
    claim,
    clearError,
  }
}
