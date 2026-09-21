// components/agent/hooks/useConfigurationQueries.ts
// P5 拆分：useConfiguration 中「不写任何 hook 状态」的链上只读查询（纯查询，无副作用）。
'use client'

import { usePublicClient } from 'wagmi'
import { useCallback } from 'react'

import { CONFIGURATION_REGISTRY_ADDRESS } from './configuration-utils'
import type { ConfigEntry } from './configuration-types'

// 完整的 ABI 定义，与智能合约完全匹配
import { CONFIGURATION_REGISTRY_ABI } from '@/abis/ConfigurationRegistry'

export interface UseConfigurationQueriesReturn {
  getConfig: (agentId: number, configKey: string) => Promise<ConfigEntry | null>
  configExists: (agentId: number, configKey: string) => Promise<boolean>
  getConfigCounter: () => Promise<number>
}

export function useConfigurationQueries(): UseConfigurationQueriesReturn {
  const publicClient = usePublicClient()

  // 获取配置详情 - 使用 publicClient 手动调用
  const getConfig = useCallback(async (agentId: number, configKey: string): Promise<ConfigEntry | null> => {
    try {
      if (agentId <= 0) {
        return null
      }

      if (!configKey || configKey.trim().length === 0) {
        return null
      }

      if (!publicClient) {
        console.error('Public client not available')
        return null
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'getConfig',
        args: [BigInt(agentId), configKey.trim()],
      })

      return result as ConfigEntry || null
    } catch (err) {
      console.error('Get config error:', err)
      return null
    }
  }, [publicClient])

  // 检查配置是否存在 - 使用 publicClient 手动调用
  const configExists = useCallback(async (agentId: number, configKey: string): Promise<boolean> => {
    try {
      if (agentId <= 0) {
        return false
      }

      if (!configKey || configKey.trim().length === 0) {
        return false
      }

      if (!publicClient) {
        return false
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'configExists',
        args: [BigInt(agentId), configKey.trim()],
      })

      return result as boolean || false
    } catch (err) {
      console.error('Check config exists error:', err)
      return false
    }
  }, [publicClient])

  // 获取配置计数器 - 使用 publicClient 手动调用
  const getConfigCounter = useCallback(async (): Promise<number> => {
    try {
      if (!publicClient) {
        return 0
      }

      const result = await publicClient.readContract({
        address: CONFIGURATION_REGISTRY_ADDRESS,
        abi: CONFIGURATION_REGISTRY_ABI,
        functionName: 'getConfigCounter',
      })

      return result ? Number(result) : 0
    } catch (err) {
      console.error('Get config counter error:', err)
      return 0
    }
  }, [publicClient])

  return {
    getConfig,
    configExists,
    getConfigCounter
  }
}
