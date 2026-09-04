// ---------------------------------------------------------------------------
// AgentX — useAgentWallets Hook（C-4 用户侧 Agent MPC 钱包管理）
// ---------------------------------------------------------------------------
// 封装 /api/v1/billing/agent-wallets（access_token）：
//   list / bind（可带验证码绑定即解锁）/ unlock / unbind / payments（代付流水）。
// 定位：纯 Agent 支付管理 —— 只关心「哪些自有 agent 配了支付钱包、付款会话是否
// 解锁、自动代付花了多少」，不暴露链上余额/转账等传统 Web3 数据。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import { GATEWAY_URL } from '@/lib/gateway'

export interface AgentWalletRow {
  agent_id: number
  email: string
  wallet_address: string
  chain: string
  session_unlocked: boolean
  session_expires_at: string | null
  created_at: string
  updated_at: string
  name: string | null
  description: string | null
}

export interface AgentPaymentRow {
  agent_id: number
  agent_name: string | null
  amount_wei: string
  ref_id: string
  rail: string | null
  created_at: string
}

export function useAgentWallets(accessToken: string | null) {
  const [wallets, setWallets] = useState<AgentWalletRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [payments, setPayments] = useState<AgentPaymentRow[]>([])
  const [paymentsLoading, setPaymentsLoading] = useState(false)

  const authHeaders = (): Record<string, string> => ({
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  })

  const load = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/billing/agent-wallets`, {
        headers: authHeaders(),
      })
      const data = await res.json() as { wallets?: AgentWalletRow[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'Failed to load agent wallets')
      setWallets(data.wallets ?? [])
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agent wallets')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken])

  useEffect(() => { load() }, [load])

  /** 绑定 MPC 钱包到自有 agent（chain 由服务端默认，多链时再扩展）。code 可选：提供时绑定即解锁。 */
  const bind = useCallback(async (agentId: number, email: string, walletAddress: string, code?: string) => {
    const res = await fetch(`${GATEWAY_URL}/api/v1/billing/agent-wallets`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ agentId, email, walletAddress, code }),
    })
    const data = await res.json() as { error?: string; bound?: boolean; unlockRequired?: boolean }
    if (!res.ok) {
      const err = new Error(data.error || 'Bind failed') as Error & { bound?: boolean; unlockRequired?: boolean }
      if (data.bound) { (err as any).bound = true; (err as any).unlockRequired = data.unlockRequired }
      throw err
    }
    await load()
  }, [accessToken, load])

  /** 解锁 MPC 付款会话（邮箱验证码） */
  const unlock = useCallback(async (agentId: number, code: string) => {
    const res = await fetch(`${GATEWAY_URL}/api/v1/billing/agent-wallets/${agentId}/unlock`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ code }),
    })
    const data = await res.json() as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Unlock failed')
    await load()
  }, [accessToken, load])

  /** 解绑 agent 的 MPC 钱包 */
  const unbind = useCallback(async (agentId: number) => {
    const res = await fetch(`${GATEWAY_URL}/api/v1/billing/agent-wallets/${agentId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const data = await res.json() as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Unbind failed')
    await load()
  }, [accessToken, load])

  /** 代付流水（自有 agent 的 MPC 自动代付记录） */
  const loadPayments = useCallback(async () => {
    if (!accessToken) return
    setPaymentsLoading(true)
    try {
      const res = await fetch(`${GATEWAY_URL}/api/v1/billing/agent-wallets/payments`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json() as { payments?: AgentPaymentRow[]; error?: string }
      if (!res.ok) throw new Error(data.error || 'Failed to load payments')
      setPayments(data.payments ?? [])
    } catch (err) {
      // 流水为辅助信息，加载失败不阻断主流程
      setPayments([])
    } finally {
      setPaymentsLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken])

  useEffect(() => { loadPayments() }, [loadPayments])

  return { wallets, loading, error, payments, paymentsLoading, bind, unlock, unbind, reload: load }
}
