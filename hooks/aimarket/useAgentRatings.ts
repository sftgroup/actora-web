// hooks/aimarket/useAgentRatings.ts
// Batch on-chain reputation reads for marketplace cards.
// Follows the read pattern in components/agent/hooks/useReputation.ts:
//   address  REPUTATION_REGISTRY_ADDRESS
//   abi      @/abis/ReputationRegistry (REPUTATION_REGISTRY_ABI)
//   args     [BigInt(agentId), [], '0x'+64 zeros, '0x'+64 zeros]
'use client'

import { useMemo } from 'react'
import { usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { REPUTATION_REGISTRY_ABI } from '@/abis/ReputationRegistry'
import { validateAddress } from '@/components/agent/hooks/contract-address'

const REPUTATION_REGISTRY_ADDRESS = validateAddress(process.env.NEXT_PUBLIC_REPUTATION_REGISTRY_ADDRESS)

// '0x' + 64 zeros (empty tag filter for the registry query)
const EMPTY_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`

export interface AgentRating {
  count: number
  rating: string // 百分制分数字符串，无数据时为 "—"
}

export interface UseAgentRatingsReturn {
  ratings: Record<number, AgentRating>
  isLoading: boolean
}

export function useAgentRatings(agentIds: number[]): UseAgentRatingsReturn {
  const publicClient = usePublicClient()
  const ids = useMemo(() => [...new Set(agentIds.filter(id => id > 0))], [agentIds])

  const { data, isLoading } = useQuery({
    queryKey: ['agentRatings', ids.join(',')],
    queryFn: async (): Promise<Record<number, AgentRating>> => {
      const map: Record<number, AgentRating> = {}
      if (!publicClient) return map

      await Promise.all(ids.map(async (agentId) => {
        try {
          const result = await publicClient.readContract({
            address: REPUTATION_REGISTRY_ADDRESS,
            abi: REPUTATION_REGISTRY_ABI,
            functionName: 'getReputationSummaryDetailed',
            args: [BigInt(agentId), [], EMPTY_BYTES32, EMPTY_BYTES32],
          }) as [bigint, bigint, number]
          const count = Number(result[0])
          // averageScorePrecise is the score scaled by 100 (uint16, decoded as bigint)
          const avgPrecise = Number(result[2])
          map[agentId] = {
            count,
            rating: count > 0 ? (avgPrecise / 100).toFixed(1) : '—',
          }
        } catch (err) {
          console.error('Get reputation summary detailed error:', err)
          map[agentId] = { count: 0, rating: '—' }
        }
      }))

      return map
    },
    enabled: !!publicClient && ids.length > 0,
    staleTime: 2 * 60 * 1000,
  })

  return {
    ratings: data || {},
    isLoading,
  }
}
