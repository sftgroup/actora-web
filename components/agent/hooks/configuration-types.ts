// components/agent/hooks/configuration-types.ts
// P5 拆分：useConfiguration 的类型真源（枚举 / 接口，纯类型无副作用）。
// 对外仍由 components/agent/hooks/useConfiguration.ts 作为公开入口 re-export。

// TypeScript 接口定义
export enum ConfigDataType {
  String = 'string',
  Number = 'number',
  Boolean = 'boolean',
  Array = 'array',
  Object = 'object'
}

export interface ConfigEntry {
  configId: bigint
  agentId: bigint
  configKey: string
  configValue: string
  dataType: ConfigDataType
  description: string
  isActive: boolean
  createdAt: bigint
  updatedAt: bigint
  createdBy: `0x${string}`
}

// 修复：导出 BulkConfigInput 接口
export interface BulkConfigInput {
  configKey: string
  configValue: string
  dataType: ConfigDataType
  description: string
}

export interface UseConfigurationReturn {
  // 配置操作
  setConfig: (
    agentId: number,
    configKey: string,
    configValue: string,
    dataType: ConfigDataType,
    description: string
  ) => Promise<`0x${string}` | undefined>
  setConfigsBulk: (
    agentId: number,
    configs: BulkConfigInput[]
  ) => Promise<`0x${string}` | undefined>
  removeConfig: (agentId: number, configKey: string) => Promise<`0x${string}` | undefined>

  // 查询功能
  getConfig: (agentId: number, configKey: string) => Promise<ConfigEntry | null>
  getAgentConfigs: (agentId: number) => Promise<ConfigEntry[]>
  getConfigKeys: (agentId: number) => Promise<string[]>
  getConfigCount: (agentId: number) => Promise<number>
  configExists: (agentId: number, configKey: string) => Promise<boolean>
  getConfigCounter: () => Promise<number>

  // 验证功能
  validateConfigValue: (value: string, dataType: ConfigDataType) => boolean
  getSupportedDataTypes: () => ConfigDataType[]

  // 实时数据
  agentConfigs: ConfigEntry[]
  configKeys: string[]
  configCount: number

  // 状态
  isSettingConfig: boolean
  isSettingConfigsBulk: boolean
  isRemovingConfig: boolean
  isLoading: boolean
  error: Error | null
  transactionHash: `0x${string}` | undefined
  isConfirming: boolean
  isConfirmed: boolean

  // 工具函数
  refetchData: (agentId: number) => Promise<void>
  resetState: () => void
}
