// components/agent/hooks/agent-registry-types.ts
// P5 拆分：useAgentRegistry 的类型真源（链类型 + 返回接口，纯类型无副作用）。
// 对外仍由 components/agent/hooks/useAgentRegistry.ts 作为公开入口 re-export（AgentChain）。

import type { PublicChainKey } from '@/lib/chains'

/** 受支持的市场链（与前端链注册表 / 网关 chain 白名单同构） */
export type AgentChain = PublicChainKey

// TypeScript 接口定义
export interface UseAgentRegistryReturn {
  // 注册功能
  registerAgent: () => Promise<`0x${string}` | undefined>
  registerAgentWithTokenURI: (tokenURI: string) => Promise<`0x${string}` | undefined>
  registerAgentWithMetadata: (tokenURI: string, metadata: Array<{key: string, value: string}>) => Promise<`0x${string}` | undefined>

  // 查询功能
  userAgents: number[]
  checkAgentExists: (agentId: number) => Promise<boolean>
  refetchAgents: () => Promise<void>

  // 元数据功能
  setMetadata: (agentId: number, key: string, value: string) => Promise<`0x${string}` | undefined>
  getMetadata: (agentId: number, key: string) => Promise<string>

  // 状态
  isRegistering: boolean
  isConfirming: boolean
  isConfirmed: boolean
  isSettingMetadata: boolean
  error: Error | null
  hash: `0x${string}` | undefined

  // 工具函数
  resetState: () => void
}
