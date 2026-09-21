// components/agent/hooks/useMultiEndpointWrites.ts
// P5 拆分：useMultiEndpoint 的「写」侧职责 —— 端点 CRUD / 协议登记的链上交易、
// 交易确认状态与错误状态。读侧（查询 + 实时数据）见 useMultiEndpointReads。
'use client'

import { useWriteContract, useAccount } from 'wagmi'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useContractTx } from '@/hooks/useContractTx'
import i18n from '@/lib/i18n'

import { MULTI_ENDPOINT_ADDRESS } from './multi-endpoint-types'

// 完整的 ABI 定义，与智能合约完全匹配
import { MULTI_ENDPOINT_ABI } from '@/abis/MultiEndpoint'

export interface UseMultiEndpointWritesReturn {
  // 端点操作
  createEndpoint: (
    agentId: number,
    name: string,
    endpointType: string,
    protocol: string,
    url: string,
    description: string
  ) => Promise<`0x${string}` | undefined>
  updateEndpoint: (
    endpointId: number,
    name: string,
    endpointType: string,
    protocol: string,
    url: string,
    description: string
  ) => Promise<`0x${string}` | undefined>
  deactivateEndpoint: (endpointId: number) => Promise<`0x${string}` | undefined>
  addProtocolSupport: (
    protocol: string,
    maxEndpointsPerAgent: number,
    requiredParams: string[]
  ) => Promise<`0x${string}` | undefined>

  // 状态
  isCreatingEndpoint: boolean
  isUpdatingEndpoint: boolean
  isDeactivatingEndpoint: boolean
  isAddingProtocolSupport: boolean
  isLoading: boolean
  error: Error | null
  transactionHash: `0x${string}` | undefined
  isConfirming: boolean
  isConfirmed: boolean

  // 工具函数
  resetWriteState: () => void
}

export function useMultiEndpointWrites(): UseMultiEndpointWritesReturn {
  const { address, isConnected } = useAccount()

  const [error, setError] = useState<Error | null>(null)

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

  // 重置写侧状态
  const resetWriteState = useCallback((): void => {
    setError(null)
    setTransactionHash(undefined)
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
    resetWriteState
  }
}
