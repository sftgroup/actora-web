// ---------------------------------------------------------------------------
// Actora — useAgentReceipts（065 调用回执）
// ---------------------------------------------------------------------------
// 公开接口 `GET /api/v1/receipts?chain=&agentId=&limit=`，按签发时间倒序。
// 回执证明「平台签发过这次调用且字段未被改动」，不证明平台没伪造，也不证明
// 模型真实推理 —— 文案上不要说成「不可篡改的推理证明」。
// ---------------------------------------------------------------------------

'use client'

import { useQuery } from '@tanstack/react-query'
import { GATEWAY_URL } from '@/lib/gateway'

export interface AgentReceiptSummary {
  receiptId: string
  chain: string
  agentId: number
  kind: string
  rail: string
  status: string
  amountWei: string
  latencyMs: number | null
  issuedAt: string
  /** 平台签名（空串 = 未配置签名私钥）。 */
  signature: string
}

export interface UseAgentReceiptsReturn {
  receipts: AgentReceiptSummary[]
  isLoading: boolean
  isError: boolean
}

const EMPTY: AgentReceiptSummary[] = []

function mapReceipt(raw: any): AgentReceiptSummary {
  return {
    receiptId: String(raw.receiptId ?? ''),
    chain: String(raw.chain ?? ''),
    agentId: Number(raw.agentId ?? 0),
    kind: String(raw.kind ?? 'run'),
    rail: String(raw.rail ?? 'none'),
    status: String(raw.status ?? 'ok'),
    amountWei: String(raw.amountWei ?? '0'),
    latencyMs: raw.latencyMs === null || raw.latencyMs === undefined ? null : Number(raw.latencyMs),
    issuedAt: String(raw.issuedAt ?? ''),
    signature: String(raw.signature ?? ''),
  }
}

export function useAgentReceipts(
  chain: string,
  agentId: number,
  limit = 10,
): UseAgentReceiptsReturn {
  const enabled = Boolean(chain) && Number.isInteger(agentId)
  const { data, isLoading, isError } = useQuery({
    queryKey: ['agent', 'receipts', chain, agentId, limit],
    queryFn: async () => {
      const params = new URLSearchParams({
        chain,
        agentId: String(agentId),
        limit: String(limit),
      })
      const res = await fetch(`${GATEWAY_URL}/api/v1/receipts?${params.toString()}`)
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`)
      const body = (await res.json().catch(() => ({}))) as { receipts?: unknown }
      return Array.isArray(body.receipts) ? body.receipts.map(mapReceipt) : []
    },
    enabled,
    staleTime: 30_000,
    retry: 1,
  })

  return { receipts: data ?? EMPTY, isLoading, isError }
}
