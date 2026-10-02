// components/agent/hooks/useAgentRegistry.ts
// #14 精简：去掉按区块强制刷新（useBlockNumber + forceRefresh）、1s refetch 节流与
// 冗余 transactionHashRef；数据新鲜度由 react-query refetchInterval + 交易确认后主动
// refetch 保证。接口（UseAgentRegistryReturn）保持不变。
'use client'

import {
  useWriteContract,
  useReadContract,
  useAccount,
  usePublicClient,
} from 'wagmi'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useContractTx } from '@/hooks/useContractTx'
import i18n from '@/lib/i18n'

import { CHAIN_CONTRACTS, CHAIN_ID_BY_CHAIN, DEFAULT_CHAIN_KEY } from '@/lib/contract-addresses'

// 完整的 ABI 定义，与智能合约完全匹配
import { IDENTITY_REGISTRY_ABI } from '@/abis/IdentityRegistry'

// 类型与纯转换工具（P5 拆分：见 ./agent-registry-types.ts / ./agent-registry-utils.ts）
import type { AgentChain, UseAgentRegistryReturn } from './agent-registry-types'
import { bytesToString, stringToBytes } from './agent-registry-utils'

// 对外导出保持原样（原文件即 AgentChain 的公开入口）
export type { AgentChain } from './agent-registry-types'

export function useOnChainAgentRegistry(chain: AgentChain = DEFAULT_CHAIN_KEY): UseAgentRegistryReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()

  // 多链：chain 决定查询/写入哪条链的 IdentityRegistry + chainId（钱包会切换网络）。
  // 写操作（register/setMetadata）与查询用**同一条链**的地址并显式传 chainId ——
  // 此前写操作固定 OxaChain 且未传 chainId，钱包在别的链上时会把交易发到该链上
  // 根本不存在的合约地址。现由调用方传入用户钱包所在的链（Studio 发布）。
  // 缺省回退默认对外链 BSC：OxaChain 是内部测试网，不在用户可见/可选路径上。
  const registryAddress = CHAIN_CONTRACTS[chain]?.identityRegistry ?? CHAIN_CONTRACTS[DEFAULT_CHAIN_KEY].identityRegistry
  const chainId = CHAIN_ID_BY_CHAIN[chain] ?? CHAIN_ID_BY_CHAIN[DEFAULT_CHAIN_KEY]
  const registryPublicClient = usePublicClient({ chainId })

  const [userAgents, setUserAgents] = useState<number[]>([])
  const [currentAgentId, setCurrentAgentId] = useState<number>(0)
  const [error, setError] = useState<Error | null>(null)

  // 注册交易 - 无参数版本
  const {
    writeContractAsync: registerWithoutURIAsync,
    isPending: isRegisteringWithoutURI,
    error: registerWithoutURIError,
    reset: resetRegisterWithoutURI
  } = useWriteContract()

  // 注册交易 - 带 tokenURI 版本
  const {
    writeContractAsync: registerWithURIAsync,
    isPending: isRegisteringWithURI,
    error: registerWithURIError,
    reset: resetRegisterWithURI
  } = useWriteContract()

  // 注册交易 - 带元数据版本
  const {
    writeContractAsync: registerWithMetadataAsync,
    isPending: isRegisteringWithMetadata,
    error: registerWithMetadataError,
    reset: resetRegisterWithMetadata
  } = useWriteContract()

  // 设置元数据交易
  const {
    writeContractAsync: setMetadataAsync,
    isPending: isSettingMetadata,
    error: setMetadataError,
    reset: resetSetMetadata
  } = useWriteContract()

  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  // 获取用户拥有的 Agents（refetchInterval 替代原按区块强制刷新）
  const {
    data: agentsData,
    refetch: refetchAgentsQuery,
    error: agentsError,
  } = useReadContract({
    address: registryAddress,
    abi: IDENTITY_REGISTRY_ABI,
    chainId,
    functionName: 'getAgentsByOwner',
    args: address ? [address] : undefined,
    query: {
      enabled: !!address && isConnected,
      staleTime: 0, // 立即过期，确保每次都会重新获取
      refetchInterval: 30_000,
    },
  })

  // 获取当前 Agent ID
  const {
    data: currentAgentIdData,
    error: currentAgentIdError,
    refetch: refetchCurrentAgentIdQuery,
  } = useReadContract({
    address: registryAddress,
    abi: IDENTITY_REGISTRY_ABI,
    chainId,
    functionName: 'getCurrentAgentId',
    query: {
      enabled: true,
      staleTime: 0,
      refetchInterval: 30_000,
    },
  })

  // 检查 Agent 是否存在
  const checkAgentExists = useCallback(async (agentId: number): Promise<boolean> => {
    try {
      if (!agentId || agentId <= 0) {
        return false
      }

      if (!registryPublicClient) {
        return false
      }

      const result = await registryPublicClient.readContract({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'agentExists',
        args: [BigInt(agentId)],
      })

      return result as boolean
    } catch (err) {
      console.error('Check agent exists error:', err)
      return false
    }
  }, [registryPublicClient, registryAddress])

  // 获取元数据
  const getMetadata = useCallback(async (agentId: number, key: string): Promise<string> => {
    try {
      if (!agentId || agentId <= 0) {
        throw new Error(i18n.t('useAgentRegistry.invalidAgentId'))
      }

      if (!key || key.trim().length === 0) {
        throw new Error(i18n.t('useAgentRegistry.metadataKeyRequired'))
      }

      if (!registryPublicClient) {
        throw new Error(i18n.t('useAgentRegistry.publicClientUnavailable'))
      }

      const result = await registryPublicClient.readContract({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'getMetadata',
        args: [BigInt(agentId), key],
      })

      if (result) {
        return bytesToString(result as `0x${string}`)
      }

      return ''
    } catch (err) {
      console.error('Get metadata error:', err)
      return ''
    }
  }, [registryPublicClient, registryAddress])

  // 错误处理 Effect
  useEffect(() => {
    const currentError = registerWithoutURIError || registerWithURIError ||
                        registerWithMetadataError || setMetadataError ||
                        agentsError || currentAgentIdError

    if (currentError) {
      setError(currentError)
    }
  }, [
    registerWithoutURIError, registerWithURIError, registerWithMetadataError,
    setMetadataError, agentsError, currentAgentIdError
  ])

  // 数据同步 Effect（react-query 结构共享保证引用稳定，无需额外去重）
  useEffect(() => {
    if (agentsData) {
      try {
        const agents = (agentsData as unknown as readonly bigint[]).map((id) => Number(id))
        setUserAgents(Array.from(new Set(agents)))
      } catch {
        setUserAgents([])
      }
    } else {
      setUserAgents([])
    }
  }, [agentsData])

  // 当前 Agent ID 同步 Effect
  useEffect(() => {
    if (currentAgentIdData !== undefined) {
      try {
        setCurrentAgentId(Number(currentAgentIdData))
      } catch {
        setCurrentAgentId(0)
      }
    }
  }, [currentAgentIdData])

  // 监听交易确认，主动刷新链上数据
  useEffect(() => {
    if (isConfirmed) {
      refetchAgentsQuery()
      refetchCurrentAgentIdQuery()
    }
  }, [isConfirmed, refetchAgentsQuery, refetchCurrentAgentIdQuery])

  // 注册函数 - 无参数版本
  const registerAgent = useCallback(async (): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useAgentRegistry.connectWalletFirst'))
      }

      setError(null)

      const hash = await registerWithoutURIAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        chainId,
        value: BigInt(1000000000000000), // 0.001 原生币（BSC=BNB / ETH 链=ETH）
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithoutURIAsync, setTransactionHash, registryAddress, chainId])

  // 注册函数 - 带 tokenURI 版本
  const registerAgentWithTokenURI = useCallback(async (tokenURI: string): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useAgentRegistry.connectWalletFirst'))
      }

      if (!tokenURI || tokenURI.trim().length === 0) {
        throw new Error(i18n.t('useAgentRegistry.tokenUriRequired'))
      }

      setError(null)

      const hash = await registerWithURIAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        args: [tokenURI],
        chainId,
        value: BigInt(1000000000000000), // 0.001 原生币（BSC=BNB / ETH 链=ETH）
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent with tokenURI error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithURIAsync, setTransactionHash, registryAddress, chainId])

  // 注册函数 - 带元数据版本
  const registerAgentWithFullMetadata = useCallback(async (
    tokenURI: string,
    metadata: Array<{key: string, value: string}>
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useAgentRegistry.connectWalletFirst'))
      }

      if (!tokenURI || tokenURI.trim().length === 0) {
        throw new Error(i18n.t('useAgentRegistry.tokenUriRequired'))
      }

      if (!metadata || metadata.length === 0) {
        throw new Error(i18n.t('useAgentRegistry.metadataRequired'))
      }

      // 修复：使用正确的元组类型
      const formattedMetadata = metadata.map(item => ({
        key: item.key,
        value: stringToBytes(item.value)
      })) as readonly {
        readonly key: string
        readonly value: `0x${string}`
      }[]

      setError(null)

      const hash = await registerWithMetadataAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'registerWithMetadata',
        args: [tokenURI, formattedMetadata],
        chainId,
        value: BigInt(1000000000000000), // 0.001 原生币（BSC=BNB / ETH 链=ETH）
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent with metadata error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithMetadataAsync, setTransactionHash, registryAddress, chainId])

  // 设置元数据
  const setMetadata = useCallback(async (
    agentId: number,
    key: string,
    value: string
  ): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useAgentRegistry.connectWalletFirst'))
      }

      if (!agentId || agentId <= 0) {
        throw new Error(i18n.t('useAgentRegistry.invalidAgentId'))
      }

      if (!key || key.trim().length === 0) {
        throw new Error(i18n.t('useAgentRegistry.metadataKeyRequired'))
      }

      setError(null)

      const valueBytes = stringToBytes(value)

      const hash = await setMetadataAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'setMetadata',
        args: [BigInt(agentId), key, valueBytes],
        chainId,
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.setMetadataFailed'))
      setError(error)
      console.error('Set metadata error:', err)
      return undefined
    }
  }, [isConnected, address, setMetadataAsync, setTransactionHash, registryAddress, chainId])

  // 重新获取用户 Agents
  const refetchAgents = useCallback(async (): Promise<void> => {
    try {
      await refetchAgentsQuery()
    } catch (err) {
      console.error('Refetch agents error:', err)
    }
  }, [refetchAgentsQuery])

  // 专门刷新当前 Agent ID 的函数
  const refetchCurrentAgentId = useCallback(async (): Promise<void> => {
    try {
      await refetchCurrentAgentIdQuery()
    } catch (err) {
      console.error('Refetch current agent ID error:', err)
    }
  }, [refetchCurrentAgentIdQuery])

  // 重置状态
  const resetState = useCallback((): void => {
    setError(null)
    setTransactionHash(undefined)
    resetRegisterWithoutURI()
    resetRegisterWithURI()
    resetRegisterWithMetadata()
    resetSetMetadata()
  }, [resetRegisterWithoutURI, resetRegisterWithURI, resetRegisterWithMetadata, resetSetMetadata, setTransactionHash])

  // 组合状态
  const isRegistering = isRegisteringWithoutURI || isRegisteringWithURI || isRegisteringWithMetadata

  // 使用 useMemo 优化返回值，避免不必要的重新渲染
  const result = useMemo(() => ({
    // 注册功能
    registerAgent,
    registerAgentWithTokenURI,
    registerAgentWithMetadata: registerAgentWithFullMetadata,

    // 查询功能
    userAgents,
    currentAgentId,
    checkAgentExists,
    refetchAgents,
    refetchCurrentAgentId,

    // 元数据功能
    setMetadata,
    getMetadata,

    // 状态
    isRegistering,
    isConfirming,
    isConfirmed,
    isSettingMetadata,
    error,
    hash: transactionHash,

    // 工具函数
    resetState
  }), [
    registerAgent,
    registerAgentWithTokenURI,
    registerAgentWithFullMetadata,
    userAgents,
    currentAgentId,
    checkAgentExists,
    refetchAgents,
    refetchCurrentAgentId,
    setMetadata,
    getMetadata,
    isRegistering,
    isConfirming,
    isConfirmed,
    isSettingMetadata,
    error,
    transactionHash,
    resetState
  ])

  return result
}
