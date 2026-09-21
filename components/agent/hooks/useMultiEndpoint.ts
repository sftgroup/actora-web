// components/agent/hooks/useMultiEndpoint.ts
'use client'

import { 
  useWriteContract, 
  useReadContract, 
  useAccount, 
  useBlockNumber,
  usePublicClient 
} from 'wagmi'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useContractTx } from '@/hooks/useContractTx'
import i18n from '@/lib/i18n'

// R7 拆分：类型、常量与纯工具函数移入独立模块
import { MULTI_ENDPOINT_ADDRESS, tupleToEndpointStats } from './multi-endpoint-types'
import type { Endpoint, ProtocolConfig, EndpointStats, UseMultiEndpointReturn } from './multi-endpoint-types'

// 保持对外 API 兼容（外部消费方从本文件导入类型）
export type { Endpoint, ProtocolConfig, EndpointStats, UseMultiEndpointReturn } from './multi-endpoint-types'

// 完整的 ABI 定义，与智能合约完全匹配
import { MULTI_ENDPOINT_ABI } from '@/abis/MultiEndpoint'

export function useMultiEndpoint(): UseMultiEndpointReturn {
  const { address, isConnected } = useAccount()
  const { data: blockNumber } = useBlockNumber({ watch: true })
  const publicClient = usePublicClient()
  
  const [error, setError] = useState<Error | null>(null)
  const [currentAgentId, setCurrentAgentId] = useState<number | null>(null)
  const [currentProtocol, setCurrentProtocol] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useState<{endpointType: string, protocol: string} | null>(null)

  // 创建端点 - 修复：使用 writeContractAsync
  const { 
    writeContractAsync: createEndpointAsync,
    isPending: isCreatingEndpoint,
    error: createEndpointError,
    reset: resetCreateEndpoint
  } = useWriteContract()

  // 更新端点 - 修复：使用 writeContractAsync
  const { 
    writeContractAsync: updateEndpointAsync,
    isPending: isUpdatingEndpoint,
    error: updateEndpointError,
    reset: resetUpdateEndpoint
  } = useWriteContract()

  // 停用端点 - 修复：使用 writeContractAsync
  const { 
    writeContractAsync: deactivateEndpointAsync,
    isPending: isDeactivatingEndpoint,
    error: deactivateEndpointError,
    reset: resetDeactivateEndpoint
  } = useWriteContract()

  // 添加协议支持 - 修复：使用 writeContractAsync
  const { 
    writeContractAsync: addProtocolSupportAsync,
    isPending: isAddingProtocolSupport,
    error: addProtocolSupportError,
    reset: resetAddProtocolSupport
  } = useWriteContract()

  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  // 修复：使用 publicClient 替代 useReadContract 以避免 ABI 参数不匹配问题
  const [agentEndpoints, setAgentEndpoints] = useState<Endpoint[]>([])
  const [activeAgentEndpoints, setActiveAgentEndpoints] = useState<Endpoint[]>([])
  const [endpointsByProtocol, setEndpointsByProtocol] = useState<Endpoint[]>([])
  const [supportedProtocols, setSupportedProtocols] = useState<string[]>([])
  const [protocolConfig, setProtocolConfig] = useState<ProtocolConfig | null>(null)
  const [endpointStats, setEndpointStats] = useState<EndpointStats | null>(null)
  const [searchResults, setSearchResults] = useState<Endpoint[]>([])

  // 错误处理 Effect
  useEffect(() => {
    const currentError = createEndpointError || updateEndpointError || deactivateEndpointError || 
                        addProtocolSupportError
    
    if (currentError) {
      setError(currentError)
    }
  }, [
    createEndpointError, updateEndpointError, deactivateEndpointError, addProtocolSupportError
  ])

  // 修复：使用 publicClient 加载数据
  const loadAgentEndpoints = useCallback(async (agentId: number) => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getAgentEndpoints',
        args: [BigInt(agentId)],
      })
      
      setAgentEndpoints(result as Endpoint[])
    } catch (err) {
      console.error('Load agent endpoints error:', err)
      setAgentEndpoints([])
    }
  }, [publicClient])

  const loadActiveAgentEndpoints = useCallback(async (agentId: number) => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getActiveAgentEndpoints',
        args: [BigInt(agentId)],
      })
      
      setActiveAgentEndpoints(result as Endpoint[])
    } catch (err) {
      console.error('Load active agent endpoints error:', err)
      setActiveAgentEndpoints([])
    }
  }, [publicClient])

  const loadSupportedProtocols = useCallback(async () => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getSupportedProtocols',
      })
      
      setSupportedProtocols(result as string[])
    } catch (err) {
      console.error('Load supported protocols error:', err)
      setSupportedProtocols([])
    }
  }, [publicClient])

  const loadProtocolConfig = useCallback(async (protocol: string) => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getProtocolConfig',
        args: [protocol],
      })
      
      setProtocolConfig(result as ProtocolConfig)
    } catch (err) {
      console.error('Load protocol config error:', err)
      setProtocolConfig(null)
    }
  }, [publicClient])

  const loadEndpointStats = useCallback(async (agentId: number) => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getAgentEndpointStats',
        args: [BigInt(agentId)],
      })
      
      // 修复：正确处理元组返回类型
      const stats = tupleToEndpointStats(result as readonly [bigint, bigint, bigint, bigint, bigint])
      setEndpointStats(stats)
    } catch (err) {
      console.error('Load endpoint stats error:', err)
      setEndpointStats(null)
    }
  }, [publicClient])

  const loadSearchResults = useCallback(async (endpointType: string, protocol: string) => {
    try {
      if (!publicClient) return
      
      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'searchEndpoints',
        args: [endpointType, protocol],
      })
      
      setSearchResults(result as Endpoint[])
    } catch (err) {
      console.error('Load search results error:', err)
      setSearchResults([])
    }
  }, [publicClient])

  // 数据自动刷新 Effect（loader 已 useCallback 化，构成稳定引用，可直接列入依赖）
  useEffect(() => {
    if (blockNumber) {
      if (currentAgentId !== null) {
        loadAgentEndpoints(currentAgentId)
        loadActiveAgentEndpoints(currentAgentId)
        loadEndpointStats(currentAgentId)
      }
      loadSupportedProtocols()
      if (currentProtocol) {
        loadProtocolConfig(currentProtocol)
      }
      if (searchParams) {
        loadSearchResults(searchParams.endpointType, searchParams.protocol)
      }
    }
  }, [
    blockNumber,
    currentAgentId,
    currentProtocol,
    searchParams,
    loadAgentEndpoints,
    loadActiveAgentEndpoints,
    loadEndpointStats,
    loadSupportedProtocols,
    loadProtocolConfig,
    loadSearchResults,
  ])

  // 创建端点 - 修复：使用 writeContractAsync
  const createEndpoint = useCallback(async (
    agentId: number,
    name: string,
    endpointType: string,
    protocol: string,
    url: string,
    description: string
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useMultiEndpoint.connectWalletFirst'))
      }

      if (agentId <= 0) {
        throw new Error(i18n.t('useMultiEndpoint.invalidAgentId'))
      }

      if (!name || name.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.endpointNameRequired'))
      }

      if (!endpointType || endpointType.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.endpointTypeRequired'))
      }

      if (!protocol || protocol.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.protocolRequired'))
      }

      if (!url || url.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.urlRequired'))
      }

      // 验证URL格式
      try {
        new URL(url)
      } catch {
        throw new Error(i18n.t('useMultiEndpoint.invalidUrl'))
      }

      setError(null)
      
      // 修复：使用 writeContractAsync 替代 writeContract
      const hash = await createEndpointAsync({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'createEndpoint',
        args: [
          BigInt(agentId),
          name,
          endpointType,
          protocol,
          url,
          description || ''
        ]
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useMultiEndpoint.createEndpointFailed'))
      setError(error)
      console.error('Create endpoint error:', err)
      return undefined
    }
  }, [isConnected, address, createEndpointAsync, setTransactionHash])

  // 更新端点 - 修复：使用 writeContractAsync
  const updateEndpoint = useCallback(async (
    endpointId: number,
    name: string,
    endpointType: string,
    protocol: string,
    url: string,
    description: string
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useMultiEndpoint.connectWalletFirst'))
      }

      if (endpointId <= 0) {
        throw new Error(i18n.t('useMultiEndpoint.invalidEndpointId'))
      }

      if (!name || name.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.endpointNameRequired'))
      }

      if (!endpointType || endpointType.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.endpointTypeRequired'))
      }

      if (!protocol || protocol.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.protocolRequired'))
      }

      if (!url || url.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.urlRequired'))
      }

      // 验证URL格式
      try {
        new URL(url)
      } catch {
        throw new Error(i18n.t('useMultiEndpoint.invalidUrl'))
      }

      setError(null)
      
      // 修复：使用 writeContractAsync 替代 writeContract
      const hash = await updateEndpointAsync({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'updateEndpoint',
        args: [
          BigInt(endpointId),
          name,
          endpointType,
          protocol,
          url,
          description || ''
        ]
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useMultiEndpoint.updateEndpointFailed'))
      setError(error)
      console.error('Update endpoint error:', err)
      return undefined
    }
  }, [isConnected, address, updateEndpointAsync, setTransactionHash])

  // 停用端点 - 修复：使用 writeContractAsync
  const deactivateEndpoint = useCallback(async (
    endpointId: number
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useMultiEndpoint.connectWalletFirst'))
      }

      if (endpointId <= 0) {
        throw new Error(i18n.t('useMultiEndpoint.invalidEndpointId'))
      }

      setError(null)
      
      // 修复：使用 writeContractAsync 替代 writeContract
      const hash = await deactivateEndpointAsync({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'deactivateEndpoint',
        args: [BigInt(endpointId)]
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useMultiEndpoint.deactivateEndpointFailed'))
      setError(error)
      console.error('Deactivate endpoint error:', err)
      return undefined
    }
  }, [isConnected, address, deactivateEndpointAsync, setTransactionHash])

  // 添加协议支持 - 修复：使用 writeContractAsync
  const addProtocolSupport = useCallback(async (
    protocol: string,
    maxEndpointsPerAgent: number,
    requiredParams: string[]
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useMultiEndpoint.connectWalletFirst'))
      }

      if (!protocol || protocol.trim().length === 0) {
        throw new Error(i18n.t('useMultiEndpoint.protocolNameRequired'))
      }

      if (maxEndpointsPerAgent <= 0) {
        throw new Error(i18n.t('useMultiEndpoint.maxEndpointsPositive'))
      }

      setError(null)
      
      // 修复：使用 writeContractAsync 替代 writeContract
      const hash = await addProtocolSupportAsync({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'addProtocolSupport',
        args: [
          protocol,
          BigInt(maxEndpointsPerAgent),
          requiredParams || []
        ]
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useMultiEndpoint.addProtocolSupportFailed'))
      setError(error)
      console.error('Add protocol support error:', err)
      return undefined
    }
  }, [isConnected, address, addProtocolSupportAsync, setTransactionHash])

  // 获取端点详情 - 修复：使用 publicClient 替代 refetch
  const getEndpoint = useCallback(async (endpointId: number): Promise<Endpoint | null> => {
    try {
      if (endpointId <= 0) {
        return null
      }

      if (!publicClient) {
        console.error('Public client not available')
        return null
      }

      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getEndpoint',
        args: [BigInt(endpointId)],
      })

      return result as Endpoint || null
    } catch (err) {
      console.error('Get endpoint error:', err)
      return null
    }
  }, [publicClient])

  // 获取Agent的所有端点 - 修复：使用 publicClient 替代 refetch
  const getAgentEndpoints = useCallback(async (agentId: number): Promise<Endpoint[]> => {
    try {
      if (agentId <= 0) {
        return []
      }

      setCurrentAgentId(agentId)
      await loadAgentEndpoints(agentId)
      return agentEndpoints
    } catch (err) {
      console.error('Get agent endpoints error:', err)
      return []
    }
  }, [loadAgentEndpoints, agentEndpoints])

  // 获取Agent的活跃端点 - 修复：使用 publicClient 替代 refetch
  const getActiveAgentEndpoints = useCallback(async (agentId: number): Promise<Endpoint[]> => {
    try {
      if (agentId <= 0) {
        return []
      }

      setCurrentAgentId(agentId)
      await loadActiveAgentEndpoints(agentId)
      return activeAgentEndpoints
    } catch (err) {
      console.error('Get active agent endpoints error:', err)
      return []
    }
  }, [loadActiveAgentEndpoints, activeAgentEndpoints])

  // 获取指定协议的所有端点 - 修复：使用 publicClient 替代 refetch
  const getEndpointsByProtocol = useCallback(async (protocol: string): Promise<Endpoint[]> => {
    try {
      if (!protocol || protocol.trim().length === 0) {
        return []
      }

      if (!publicClient) {
        console.error('Public client not available')
        return []
      }

      const result = await publicClient.readContract({
        address: MULTI_ENDPOINT_ADDRESS,
        abi: MULTI_ENDPOINT_ABI,
        functionName: 'getEndpointsByProtocol',
        args: [protocol],
      })

      setEndpointsByProtocol(result as Endpoint[])
      return result as Endpoint[] || []
    } catch (err) {
      console.error('Get endpoints by protocol error:', err)
      return []
    }
  }, [publicClient])

  // 获取支持的协议列表 - 修复：使用 publicClient 替代 refetch
  const getSupportedProtocols = useCallback(async (): Promise<string[]> => {
    try {
      await loadSupportedProtocols()
      return supportedProtocols
    } catch (err) {
      console.error('Get supported protocols error:', err)
      return []
    }
  }, [loadSupportedProtocols, supportedProtocols])

  // 获取协议配置 - 修复：使用 publicClient 替代 refetch
  const getProtocolConfig = useCallback(async (protocol: string): Promise<ProtocolConfig | null> => {
    try {
      if (!protocol || protocol.trim().length === 0) {
        return null
      }

      setCurrentProtocol(protocol)
      await loadProtocolConfig(protocol)
      return protocolConfig
    } catch (err) {
      console.error('Get protocol config error:', err)
      return null
    }
  }, [loadProtocolConfig, protocolConfig])

  // 检查协议是否支持
  const isProtocolSupported = useCallback(async (protocol: string): Promise<boolean> => {
    try {
      if (!protocol || protocol.trim().length === 0) {
        return false
      }

      const config = await getProtocolConfig(protocol)
      return config ? config.isSupported : false
    } catch (err) {
      console.error('Check protocol support error:', err)
      return false
    }
  }, [getProtocolConfig])

  // 获取Agent端点统计 - 修复：使用 publicClient 替代 refetch
  const getAgentEndpointStats = useCallback(async (agentId: number): Promise<EndpointStats | null> => {
    try {
      if (agentId <= 0) {
        return null
      }

      setCurrentAgentId(agentId)
      await loadEndpointStats(agentId)
      return endpointStats
    } catch (err) {
      console.error('Get agent endpoint stats error:', err)
      return null
    }
  }, [loadEndpointStats, endpointStats])

  // 搜索端点 - 修复：使用 publicClient 替代 refetch
  const searchEndpoints = useCallback(async (
    endpointType: string,
    protocol: string
  ): Promise<Endpoint[]> => {
    try {
      setSearchParams({ endpointType, protocol })
      await loadSearchResults(endpointType, protocol)
      return searchResults
    } catch (err) {
      console.error('Search endpoints error:', err)
      return []
    }
  }, [loadSearchResults, searchResults])

  // 重新获取所有数据
  const refetchData = useCallback(async (): Promise<void> => {
    try {
      await Promise.all([
        loadSupportedProtocols(),
        currentAgentId !== null && loadAgentEndpoints(currentAgentId),
        currentAgentId !== null && loadActiveAgentEndpoints(currentAgentId),
        currentAgentId !== null && loadEndpointStats(currentAgentId),
        currentProtocol && loadProtocolConfig(currentProtocol),
        searchParams && loadSearchResults(searchParams.endpointType, searchParams.protocol)
      ].filter(Boolean))
    } catch (err) {
      console.error('Refetch data error:', err)
    }
  }, [
    currentAgentId,
    currentProtocol,
    searchParams,
    loadAgentEndpoints,
    loadActiveAgentEndpoints,
    loadEndpointStats,
    loadSupportedProtocols,
    loadProtocolConfig,
    loadSearchResults,
  ])

  // 重置状态
  const resetState = useCallback((): void => {
    setError(null)
    setTransactionHash(undefined)
    setCurrentAgentId(null)
    setCurrentProtocol(null)
    setSearchParams(null)
    resetCreateEndpoint()
    resetUpdateEndpoint()
    resetDeactivateEndpoint()
    resetAddProtocolSupport()
  }, [
    resetCreateEndpoint,
    resetUpdateEndpoint,
    resetDeactivateEndpoint,
    resetAddProtocolSupport,
    setTransactionHash,
  ])

  // 计算状态
  const isLoading = useMemo(() => 
    isCreatingEndpoint || isUpdatingEndpoint || isDeactivatingEndpoint || isAddingProtocolSupport,
    [
      isCreatingEndpoint,
      isUpdatingEndpoint,
      isDeactivatingEndpoint,
      isAddingProtocolSupport
    ]
  )

  return {
    // 端点操作
    createEndpoint,
    updateEndpoint,
    deactivateEndpoint,
    addProtocolSupport,
    
    // 查询功能
    getEndpoint,
    getAgentEndpoints,
    getActiveAgentEndpoints,
    getEndpointsByProtocol,
    getSupportedProtocols,
    getProtocolConfig,
    isProtocolSupported,
    getAgentEndpointStats,
    searchEndpoints,
    
    // 实时数据
    agentEndpoints,
    activeAgentEndpoints,
    endpointsByProtocol,
    supportedProtocols,
    protocolConfig,
    endpointStats,
    searchResults,
    
    // 状态
    isCreatingEndpoint,
    isUpdatingEndpoint,
    isDeactivatingEndpoint,
    isAddingProtocolSupport,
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
