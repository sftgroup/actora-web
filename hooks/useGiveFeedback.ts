// ---------------------------------------------------------------------------
// Actora — useGiveFeedback
// ---------------------------------------------------------------------------
// P3.1：写官方 ERC-8004 canonical ReputationRegistry 的 giveFeedback。
//
//   rating 1–5 → value = rating × 20、valueDecimals = 0（映射到 0–100 分）
//   tag1 默认 'user-review'，tag2 默认空
//   endpoint = 当前站点 origin；feedbackURI 为空串
//   feedbackHash = keccak256(toBytes(comment))；无 comment 时用 bytes32 零哈希
//
// 错误码：walletNotConnected / wrongChain / userRejected / txFailed
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useState } from 'react'
import { useAccount } from 'wagmi'
import { keccak256, toBytes, type Hex } from 'viem'
import { REPUTATION_REGISTRY_CANONICAL_ABI } from '@/abis/ReputationRegistryCanonical'
import {
  canonicalReputationRegistryFor,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'
import { useChainWrite, ChainWriteError } from '@/hooks/useChainWrite'
import { useContractTx } from './useContractTx'

const ZERO_FEEDBACK_HASH: Hex = `0x${'0'.repeat(64)}`

interface GiveFeedbackParams {
  chain: SubscriptionChainKey
  agentId: number | string | bigint
  rating: number
  comment?: string
  tag1?: string
  tag2?: string
}

interface UseGiveFeedbackReturn {
  txHash: Hex | undefined
  isConfirming: boolean
  isConfirmed: boolean
  error: string | null
  write: () => Promise<Hex>
}

function isUserRejected(err: unknown): boolean {
  const e = err as { code?: number; message?: string; cause?: { code?: number } } | null
  if (!e) return false
  if (e.code === 4001 || e.cause?.code === 4001) return true
  return /user rejected|user denied|rejected the request|denied transaction/i.test(e.message ?? '')
}

function toAgentId(value: number | string | bigint): bigint | null {
  if (typeof value === 'bigint') return value >= BigInt(0) ? value : null
  const raw = String(value ?? '').trim()
  if (!/^\d+$/.test(raw)) return null
  return BigInt(raw)
}

/** 纯计算：把 1–5 星映射为合约参数（导出于测试与复用）。 */
function buildFeedbackArgs(params: GiveFeedbackParams, origin: string) {
  const agentId = toAgentId(params.agentId)
  if (agentId === null) throw new Error('invalidAgentId')
  if (!Number.isInteger(params.rating) || params.rating < 1 || params.rating > 5) {
    throw new Error('invalidRating')
  }

  const comment = params.comment ?? ''
  const feedbackHash = comment.trim() ? keccak256(toBytes(comment)) : ZERO_FEEDBACK_HASH

  return {
    agentId,
    value: BigInt(params.rating * 20),
    valueDecimals: 0,
    tag1: params.tag1 ?? 'user-review',
    tag2: params.tag2 ?? '',
    endpoint: origin,
    feedbackURI: '',
    feedbackHash,
  }
}

export function useGiveFeedback(params: GiveFeedbackParams): UseGiveFeedbackReturn {
  const { address, isConnected } = useAccount()
  const { write: chainWrite } = useChainWrite()
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()
  const [error, setError] = useState<string | null>(null)

  const write = useCallback(async (): Promise<Hex> => {
    setError(null)

    if (!isConnected || !address) {
      setError('walletNotConnected')
      throw new Error('walletNotConnected')
    }

    let args: ReturnType<typeof buildFeedbackArgs>
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      args = buildFeedbackArgs(params, origin)
    } catch (err) {
      const code = (err as Error).message || 'txFailed'
      setError(code)
      throw err
    }

    try {
      // 评价交易必须落在 agent 所在链：切链由 useChainWrite 统一处理
      // （钱包错链时先切一次；拒绝切链则抛 ChainWriteError，下面按 reason 映射）。
      const hash = await chainWrite({
        chain: params.chain,
        address: canonicalReputationRegistryFor(params.chain),
        abi: REPUTATION_REGISTRY_CANONICAL_ABI,
        functionName: 'giveFeedback',
        args: [
          args.agentId,
          args.value,
          args.valueDecimals,
          args.tag1,
          args.tag2,
          args.endpoint,
          args.feedbackURI,
          args.feedbackHash,
        ],
      })
      setTransactionHash(hash)
      return hash
    } catch (err) {
      const code = err instanceof ChainWriteError
        ? (err.reason === 'switch_rejected' ? 'userRejected' : 'wrongChain')
        : (isUserRejected(err) ? 'userRejected' : 'txFailed')
      setError(code)
      throw new Error(code)
    }
  }, [
    isConnected,
    address,
    params,
    chainWrite,
    setTransactionHash,
  ])

  return {
    txHash: transactionHash,
    isConfirming,
    isConfirmed,
    error,
    write,
  }
}
