// components/payments/chain-plan/types.ts — ChainPlanPay 公共类型
import type { PublicChainKey } from '@/lib/chains'

/** 结算链：与前端链注册表一致（bsc / ethereum / base）。 */
export type SettlementChainKey = PublicChainKey

export type PayStage = 'idle' | 'creating' | 'signing' | 'confirming'

export interface ChainAsset {
  symbol: string
  address: string
  decimals: number
  minUnits: string
  roles: string[]
}

export interface ChainPlanOrder {
  intentId: string
  chain: SettlementChainKey
  asset: { symbol: string; address: string; decimals: number; amount: string }
  payTo: string
  /** 邮箱订单专属收款地址（与 payTo 同值；钱包订单不返回）。 */
  depositAddress?: string
  expiresAt: string
}

export interface ChainPlanAdapter {
  create(args: { chain: SettlementChainKey; symbol: string }): Promise<ChainPlanOrder>
  confirm(args: { intentId: string; chain: SettlementChainKey; txHash: string }): Promise<{ claimUrl: string | null }>
  /**
   * 邮箱订单的自动到账轮询（可选）：扫链 worker 核销后前端据此展示结果，
   * 用户无需回填 txHash。钱包直付不提供此方法。
   */
  status?(args: { intentId: string }): Promise<{ status: string; claimUrl: string | null }>
  /**
   * 邮箱订单恢复（可选）：刷新 / 关页后按 intentId 取回地址、金额与有效期，
   * 继续等款或直接拿回领取链接。钱包直付不提供此方法。
   */
  get?(args: { intentId: string }): Promise<ChainPlanOrder>
}
