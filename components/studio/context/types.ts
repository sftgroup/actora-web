// components/studio/context/types.ts — Studio 上下文类型
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import type { AgentForm } from '../types'

/** 一次发布所用的 payload 密钥材料。hosted=false 表示网关不可用时的本地兜底。 */
export interface PayloadKeyMaterial {
  keyId: string
  publicKey: string
  payloadKeyMode: string
  hosted: boolean
  /** 仅本地兜底时存在（hosted 时私钥由平台保管、绝不回传浏览器）。 */
  privateKey?: string
}

export interface StudioCtx {
  form: AgentForm
  setForm: (f: AgentForm | ((prev: AgentForm) => AgentForm)) => void
  fieldErrors: Record<string, string>
  setFieldErrors: (e: Record<string, string>) => void
  /** 清掉单个字段的错误：输入框改动后红字应立即消失，而不是等下一次导航。 */
  clearFieldError: (key: string) => void
  publishing: boolean
  error: string | null
  /** 非致命提示（如：网关不可用 → 本地生成密钥，需自行保存私钥）。 */
  keyWarning: string | null
  txHash: string | null
  ipfsHash: string | null
  isConnected: boolean
  isConfirming: boolean
  /** 本次发布所用的对外市场链（= 用户钱包当前所在链；不在对外链时退到默认链）。 */
  publishChain: SubscriptionChainKey
  /** 发布计价币，随 publishChain 取该链原生币。 */
  publishCurrency: string
  /** 本次发布解析出的 agentId（中心化为负 ID）。 */
  publishedAgentId: number | null
  /** 本次发布所在链：bsc/ethereum/base 或 central。 */
  publishedChain: SubscriptionChainKey | 'central' | null
  listingBusy: boolean
  listingError: string | null
  /** 上架结果：探活通过 live，失败 failed（带 24h 冷却重试时间），平台托管 platform（无外部端点）。 */
  listingResult: { status: 'live' | 'failed' | 'platform'; retryAfter: string | null } | null
  publish: () => Promise<void>
  /** 额外一步：把已发布的 Agent 上架到市场（发布本身不会上架）。 */
  listToMarket: (opts?: { skipKeyCheck?: boolean }) => Promise<void>
  /** 上架前检测到租户没有默认 LLM Key，等待作者确认。 */
  listingKeyMissing: boolean
  dismissListingKeyWarning: () => void
  addSkill: () => void
  updateSkill: (i: number, field: string, value: string) => void
  removeSkill: (i: number) => void
  /** 草稿是否已从 sessionStorage 恢复完毕（发布页等守卫要等它，避免误判空表单）。 */
  draftReady: boolean
  /** 清空草稿：表单与本次发布结果一起复位。 */
  resetDraft: () => void
}
