// ---------------------------------------------------------------------------
// Actora — A2A shared types, constants & helpers
// ---------------------------------------------------------------------------
// Extracted from app/a2a/page.tsx (R7 split); moved to lib/ so the user
// dashboard can reuse the on-chain A2A task view after /a2a was removed.
// ---------------------------------------------------------------------------

import { createPublicClient, http } from 'viem'
import { oxaChain } from '@/lib/wagmi/config'

export const publicClient = createPublicClient({ chain: oxaChain, transport: http() })

export const TASK_TYPE_PRESETS = ['Audit', 'Analyze', 'Summarize', 'Research', 'Translate', 'Generate Report']

export interface A2ATaskDisplay {
  taskId: number; agentId: number; taskType: string
  inputData: string; outputData: string; status: number
  clientAddress: string; createdAt: number; completedAt: number
}

export interface GatewayTaskStatus {
  status: number  // 0=pending, 1=processing, 2=completed, 3=failed, 4=awaiting_payment
  output_data?: string
  llm_model?: string
  processed_at?: string
  // awaiting_payment (status=4) 时由 gateway 写入的付款信息
  payment_payer?: string
  payment_amount_wei?: string
  payment_pay_to?: string
  payment_target_agent_id?: number
  payment_ref?: string
  // AItrader REQ-2：挂起时可用的付款选项（预存 + Session Key 自动扣费）
  payment_pay_options?: { prepay: boolean; sessionKey: boolean }
}

export interface AgentOption { id: number; name: string; description: string; owner?: string }
