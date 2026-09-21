// components/agent/hooks/useMultiEndpointReads.ts
// P5 拆分：useMultiEndpoint 的「读」侧职责 —— 端点/协议/统计查询、实时数据与自动刷新。
// 本 hook 不持有写交易状态（error / transactionHash 归 useMultiEndpointWrites）。
'use client'

import { useBlockNumber, usePublicClient } from 'wagmi'
import { useState, useEffect, useCallback } from 'react'

import { MULTI_ENDPOINT_ADDRESS, tupleToEndpointStats } from './multi-endpoint-types'
import type { Endpoint, ProtocolConfig, EndpointStats } from './multi-endpoint-types'

// 完整的 ABI 定义，与智能合约完全匹配
import { MULTI_ENDPOINT_ABI } from '@/abis/MultiEndpoint'

export interface UseMultiEndpointReadsReturn {
  // 查询功能
  getEndpoint: (endpointId: number) => Promise<Endpoint | null>
  getAgentEndpoints: (agentId: number) => Promise<Endpoint[]>
  getActiveAgentEndpoints: (agentId: number) => Promise<Endpoint[]>
  getEndpointsByProtocol: (protocol: string) => Promise<Endpoint[]>
  getSupportedProtocols: () => Promise<string[]>
  getProtocolConfig: (protocol: string) => Promise<ProtocolConfig | null>
  isProtocolSupported: (protocol: string) => Promise<boolean>
  getAgentEndpointStats: (agentId: number) => Promise<EndpointStats | null>
  searchEndpoints: (endpointType: string, protocol: string) => Promise<Endpoint[]>

  // 实时数据
  agentEndpoints: Endpoint[]
  activeAgentEndpoints: Endpoint[]
  endpointsByProtocol: Endpoint[]
  supportedProtocols: string[]
  protocolConfig: ProtocolConfig | null
  endpointStats: EndpointStats | null
  searchResults: Endpoint[]

  // 工具函数
  refetchData: () => Promise<void>
  resetReadState: () => void
}

export function useMultiEndpointReads(): UseMultiEndpointReadsReturn {
  const { data: blockNumber } = useBlockNumber({ watch: true })
  const publicClient = usePublicClient()

  const [currentAgentId, setCurrentAgentId] = useState<number | null>(null)
  const [currentProtocol, setCurrentProtocol] = useState<string | null>(null)
  const [searchParams, setSearchParams] = useState<{endpointType: string, protocol: string} | null>(null)

  // 修复：使用 publicClient 替代 useReadContract 以避免 ABI 参数不匹配问题
  const [agentEndpoints, setAgentEndpoints] = useState<Endpoint[]>([])
  const [activeAgentEndpoints, setActiveAgentEndpoints] = useState<Endpoint[]>([])
  const [endpointsByProtocol, setEndpointsByProtocol] = useState<Endpoint[]>([])
  const [supportedProtocols, setSupportedProtocols] = useState<string[]>([])
  const [protocolConfig, setProtocolConfig] = useState<ProtocolConfig | null>(null)
  const [endpointStats, setEndpointStats] = useState<EndpointStats | null>(null)
  const [searchResults, setSearchResults] = useState<Endpoint[]>([])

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

  // 重置读侧状态（写交易状态由 useMultiEndpointWrites.resetWriteState 负责）
  const resetReadState = useCallback((): void => {
    setCurrentAgentId(null)
    setCurrentProtocol(null)
    setSearchParams(null)
  }, [])

  return {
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

    // 工具函数
    refetchData,
    resetReadState,
  }
}
