// components/agent/hooks/reputation-types.ts
// P5 拆分：useReputation 的类型真源（接口，纯类型无副作用）。
// 对外仍由 components/agent/hooks/useReputation.ts 作为公开入口 re-export。

// TypeScript 接口定义
export interface ReputationSummary {
  count: bigint
  averageScore: number
  totalScore?: bigint
  averageScorePrecise?: number
}

export interface Feedback {
  score: number
  tag1: string
  tag2: string
  isRevoked: boolean
}

export interface UseReputationReturn {
  // 查询功能
  getReputationSummary: (agentId: number) => Promise<ReputationSummary | null>
  getReputationSummaryDetailed: (agentId: number) => Promise<ReputationSummary | null>
  getFeedback: (agentId: number, clientAddress: string, index: number) => Promise<Feedback | null>
  getAgentClients: (agentId: number) => Promise<string[]>
  getLastFeedbackIndex: (agentId: number, clientAddress: string) => Promise<number>

  // 提交反馈功能
  giveFeedback: (
    agentId: number,
    score: number,
    tag1: string,
    tag2: string,
    fileuri: string,
    filehash: string,
    feedbackAuth: string
  ) => Promise<`0x${string}` | undefined>

  revokeFeedback: (agentId: number, feedbackIndex: number) => Promise<`0x${string}` | undefined>
  appendResponse: (
    agentId: number,
    clientAddress: string,
    feedbackIndex: number,
    responseUri: string,
    responseHash: string
  ) => Promise<`0x${string}` | undefined>

  // 实时数据
  reputationSummary: ReputationSummary | null
  reputationSummaryDetailed: ReputationSummary | null
  agentClients: string[]

  // 状态
  isGivingFeedback: boolean
  isRevokingFeedback: boolean
  isAppendingResponse: boolean
  isLoading: boolean
  error: Error | null
  transactionHash: `0x${string}` | undefined
  isConfirming: boolean
  isConfirmed: boolean

  // 工具函数
  refetchData: (agentId: number) => Promise<void>
  resetState: () => void
}
