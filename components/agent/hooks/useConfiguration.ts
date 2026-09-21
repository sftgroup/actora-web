// components/agent/hooks/useConfiguration.ts
// P5 拆分：本文件保留为「公开入口」——对外导出（含 ConfigDataType 枚举）与行为完全不变。
// 实现按职责拆到：
//   - ./configuration-types.ts      枚举 / 接口（纯类型真源）
//   - ./configuration-utils.ts      注册表地址常量 + 纯校验函数
//   - ./useConfigurationQueries.ts  不写 hook 状态的链上只读查询
// 说明：写侧（setConfig/setConfigsBulk/removeConfig）与读侧（getAgentConfigs/getConfigKeys/
// getConfigCount）共享 currentAgentId 与交易确认（isConfirmed → refetchData）状态，属有状态
// 耦合，未硬拆；错误状态亦由写交易驱动，保持原样。
'use client'

import { 
  useWriteContract, 
  useAccount, 
  usePublicClient 
} from 'wagmi'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useContractTx } from '@/hooks/useContractTx'
import i18n from '@/lib/i18n'

import { CONFIGURATION_REGISTRY_ADDRESS, getSupportedDataTypes, validateConfigValue } from './configuration-utils'
import { useConfigurationQueries } from './useConfigurationQueries'
import type { BulkConfigInput, ConfigDataType, ConfigEntry, UseConfigurationReturn } from './configuration-types'

// 完整的 ABI 定义，与智能合约完全匹配
import { CONFIGURATION_REGISTRY_ABI } from '@/abis/ConfigurationRegistry'

// 对外导出保持原样（原文件即这些符号的公开入口）
export { ConfigDataType } from './configuration-types'
export type { ConfigEntry, BulkConfigInput } from './configuration-types'

export function useConfiguration(): UseConfigurationReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  
  const [error, setError] = useState<Error | null>(null)
  const [currentAgentId, setCurrentAgentId] = useState<number | null>(null)
  const [agentConfigs, setAgentConfigs] = useState<ConfigEntry[]>([])
  const [configKeys, setConfigKeys] = useState<string[]>([])
  const [configCount, setConfigCount] = useState<number>(0)

  // 不写 hook 状态的链上只读查询（getConfig / configExists / getConfigCounter）
  const { getConfig, configExists, getConfigCounter } = useConfigurationQueries()

  // 修复：使用 writeContractAsync 并确保参数正确传递
  const { 
    writeContractAsync: setConfigAsync,
    isPending: isSettingConfig,
    error: setConfigError,
    reset: resetSetConfig
  } = useWriteContract()

  const { 
    writeContractAsync: setConfigsBulkAsync,
    isPending: isSettingConfigsBulk,
    error: setConfigsBulkError,
    reset: resetSetConfigsBulk
  } = useWriteContract()

  const { 
    writeContractAsync: removeConfigAsync,
    isPending: isRemovingConfig,
    error: removeConfigError,
    reset: resetRemoveConfig
  } = useWriteContract()

  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  // 错误处理 Effect
  useEffect(() => {
    const currentError = setConfigError || setConfigsBulkError || removeConfigError
    
    if (currentError) {
      console.error('Configuration hook error:', currentError)
      setError(currentError)
    }
  }, [
    setConfigError, 
    setConfigsBulkError, 
    removeConfigError
  ])

  // 设置配置
  const setConfig = useCallback(async (
    agentId: number,
    configKey: string,
    configValue: string,
    dataType: ConfigDataType,
    description: string
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useConfiguration.connectWalletFirst'))
      }

      if (agentId <= 0) {
        throw new Error(i18n.t('useConfiguration.invalidAgentId'))
      }

      if (!configKey || configKey.trim().length === 0) {
        throw new Error(i18n.t('useConfiguration.configKeyRequired'))
      }

      if (!configValue || configValue.trim().length === 0) {
        throw new Error(i18n.t('useConfiguration.configValueRequired'))
      }

      if (!dataType || !getSupportedDataTypes().includes(dataType)) {
        throw new Error(i18n.t('useConfiguration.invalidDataType'))
      }

      // 验证配置值
      if (!validateConfigValue(configValue, dataType)) {
        throw new Error(i18n.t('useConfiguration.configValueTypeMismatch', { dataType }))
      }

      setError(null)
      
      const hash = await setConfigAsync({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'setConfig',
        args: [
          BigInt(agentId),
          configKey.trim(),
          configValue.trim(),
          dataType,
          (description || '').trim()
        ]
      })

      setTransactionHash(hash)
      setCurrentAgentId(agentId)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useConfiguration.setConfigFailed'))
      setError(error)
      console.error('Set config error:', err)
      return undefined
    }
  }, [isConnected, address, setConfigAsync, setTransactionHash])

  // 批量设置配置
  const setConfigsBulk = useCallback(async (
    agentId: number,
    configs: BulkConfigInput[]
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useConfiguration.connectWalletFirst'))
      }

      if (agentId <= 0) {
        throw new Error(i18n.t('useConfiguration.invalidAgentId'))
      }

      if (!configs || configs.length === 0) {
        throw new Error(i18n.t('useConfiguration.configListRequired'))
      }

      if (configs.length > 50) {
        throw new Error(i18n.t('useConfiguration.configBulkLimit'))
      }

      // 验证所有配置
      const configKeys: string[] = []
      const configValues: string[] = []
      const dataTypes: string[] = []
      const descriptions: string[] = []

      for (const config of configs) {
        if (!config.configKey || config.configKey.trim().length === 0) {
          throw new Error(i18n.t('useConfiguration.configKeyRequired'))
        }

        if (!config.configValue || config.configValue.trim().length === 0) {
          throw new Error(i18n.t('useConfiguration.configValueRequired'))
        }

        if (!config.dataType || !getSupportedDataTypes().includes(config.dataType)) {
          throw new Error(i18n.t('useConfiguration.invalidDataTypeWithValue', { dataType: config.dataType }))
        }

        if (!validateConfigValue(config.configValue, config.dataType)) {
          throw new Error(i18n.t('useConfiguration.configValueTypeMismatchWithKey', { configKey: config.configKey, dataType: config.dataType }))
        }

        configKeys.push(config.configKey.trim())
        configValues.push(config.configValue.trim())
        dataTypes.push(config.dataType)
        descriptions.push((config.description || '').trim())
      }

      setError(null)
      
      const hash = await setConfigsBulkAsync({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'setConfigsBulk',
        args: [
          BigInt(agentId),
          configKeys,
          configValues,
          dataTypes,
          descriptions
        ]
      })

      setTransactionHash(hash)
      setCurrentAgentId(agentId)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useConfiguration.setConfigsBulkFailed'))
      setError(error)
      console.error('Set configs bulk error:', err)
      return undefined
    }
  }, [isConnected, address, setConfigsBulkAsync, setTransactionHash])

  // 删除配置
  const removeConfig = useCallback(async (
    agentId: number,
    configKey: string
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useConfiguration.connectWalletFirst'))
      }

      if (agentId <= 0) {
        throw new Error(i18n.t('useConfiguration.invalidAgentId'))
      }

      if (!configKey || configKey.trim().length === 0) {
        throw new Error(i18n.t('useConfiguration.configKeyRequired'))
      }

      setError(null)
      
      const hash = await removeConfigAsync({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'removeConfig',
        args: [BigInt(agentId), configKey.trim()]
      })

      setTransactionHash(hash)
      setCurrentAgentId(agentId)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useConfiguration.removeConfigFailed'))
      setError(error)
      console.error('Remove config error:', err)
      return undefined
    }
  }, [isConnected, address, removeConfigAsync, setTransactionHash])

  // 获取Agent的所有配置 - 修复：使用 publicClient 手动调用
  const getAgentConfigs = useCallback(async (agentId: number): Promise<ConfigEntry[]> => {
    try {
      if (agentId <= 0) {
        return []
      }

      if (!publicClient) {
        console.error('Public client not available')
        return []
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'getAgentConfigs',
        args: [BigInt(agentId)],
      })

      const configs = (result as ConfigEntry[]) || []
      setAgentConfigs(configs)
      setCurrentAgentId(agentId)
      return configs
    } catch (err) {
      console.error('Get agent configs error:', err)
      return []
    }
  }, [publicClient])

  // 获取Agent的配置键列表 - 修复：使用 publicClient 手动调用
  const getConfigKeys = useCallback(async (agentId: number): Promise<string[]> => {
    try {
      if (agentId <= 0) {
        return []
      }

      if (!publicClient) {
        console.error('Public client not available')
        return []
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'getConfigKeys',
        args: [BigInt(agentId)],
      })

      const keys = (result as string[]) || []
      setConfigKeys(keys)
      return keys
    } catch (err) {
      console.error('Get config keys error:', err)
      return []
    }
  }, [publicClient])

  // 获取配置数量 - 修复：使用 publicClient 手动调用
  const getConfigCount = useCallback(async (agentId: number): Promise<number> => {
    try {
      if (agentId <= 0) {
        return 0
      }

      if (!publicClient) {
        console.error('Public client not available')
        return 0
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'getConfigCount',
        args: [BigInt(agentId)],
      })

      const count = result ? Number(result) : 0
      setConfigCount(count)
      return count
    } catch (err) {
      console.error('Get config count error:', err)
      return 0
    }
  }, [publicClient])

  // 重新获取所有数据 - 修复：手动调用所有数据获取函数
  const refetchData = useCallback(async (agentId: number): Promise<void> => {
    try {
      if (agentId <= 0) {
        return
      }

      await Promise.all([
        getAgentConfigs(agentId),
        getConfigKeys(agentId),
        getConfigCount(agentId)
      ])
    } catch (err) {
      console.error('Refetch data error:', err)
    }
  }, [getAgentConfigs, getConfigKeys, getConfigCount])

  // 修复：在交易确认后手动刷新数据，而不是依赖自动刷新
  // 说明：依赖数组含 refetchData，必须定义在其之后（依赖数组为同步求值，否则 TDZ）。
  useEffect(() => {
    if (isConfirmed && currentAgentId) {
      refetchData(currentAgentId)
    }
  }, [isConfirmed, currentAgentId, refetchData])

  // 重置状态
  const resetState = useCallback((): void => {
    setError(null)
    setTransactionHash(undefined)
    setCurrentAgentId(null)
    setAgentConfigs([])
    setConfigKeys([])
    setConfigCount(0)
    resetSetConfig()
    resetSetConfigsBulk()
    resetRemoveConfig()
  }, [
    resetSetConfig,
    resetSetConfigsBulk,
    resetRemoveConfig,
    setTransactionHash
  ])

  // 计算状态
  const isLoading = useMemo(() => 
    isSettingConfig || isSettingConfigsBulk || isRemovingConfig,
    [isSettingConfig, isSettingConfigsBulk, isRemovingConfig]
  )

  return {
    // 配置操作
    setConfig,
    setConfigsBulk,
    removeConfig,
    
    // 查询功能
    getConfig,
    getAgentConfigs,
    getConfigKeys,
    getConfigCount,
    configExists,
    getConfigCounter,
    
    // 验证功能
    validateConfigValue,
    getSupportedDataTypes,
    
    // 实时数据
    agentConfigs,
    configKeys,
    configCount,
    
    // 状态
    isSettingConfig,
    isSettingConfigsBulk,
    isRemovingConfig,
    isLoading,
    error,
    transactionHash,
    isConfirming,
    isConfirmed,
    
    // 工具函数
    refetchData,
    resetState
  }
}
