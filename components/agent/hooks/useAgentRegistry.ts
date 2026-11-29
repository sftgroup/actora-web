// components/agent/hooks/useAgentRegistry.ts
// #14 精简：去掉按区块强制刷新（useBlockNumber + forceRefresh）、1s refetch 节流与
// 冗余 transactionHashRef；数据新鲜度由 react-query refetchInterval + 交易确认后主动
// refetch 保证。canonical 注册表非 Enumerable，自有 Agent 列表改由网关按 owner 读取。
'use client'

import {
  useWriteContract,
  useAccount,
  usePublicClient,
} from 'wagmi'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useContractTx } from '@/hooks/useContractTx'
import { useEnsureChain } from '@/hooks/useEnsureChain'
import { GATEWAY_URL } from '@/lib/gateway'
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

  // 多链：chain 决定查询/写入哪条链的 IdentityRegistry + chainId。
  // 写操作前统一经过 useEnsureChain，保证钱包网络与 chain 一致后再发交易
  // （缺少这一步时 wagmi 会因 ChainMismatchError 直接失败，而不是“引导切网”）。
  // 现由调用方传入用户钱包所在的链（Studio 发布），缺省回退默认对外链 BSC。
  const registryAddress = CHAIN_CONTRACTS[chain]?.identityRegistry ?? CHAIN_CONTRACTS[DEFAULT_CHAIN_KEY].identityRegistry
  const chainId = CHAIN_ID_BY_CHAIN[chain] ?? CHAIN_ID_BY_CHAIN[DEFAULT_CHAIN_KEY]
  const registryPublicClient = usePublicClient({ chainId })
  const ensureChain = useEnsureChain()

  const [userAgents, setUserAgents] = useState<number[]>([])
  const [error, setError] = useState<Error | null>(null)

  // 注册交易 - 无参数版本
  const {
    mutateAsync: registerWithoutURIAsync,
    isPending: isRegisteringWithoutURI,
    error: registerWithoutURIError,
    reset: resetRegisterWithoutURI
  } = useWriteContract()

  // 注册交易 - 带 tokenURI 版本
  const {
    mutateAsync: registerWithURIAsync,
    isPending: isRegisteringWithURI,
    error: registerWithURIError,
    reset: resetRegisterWithURI
  } = useWriteContract()

  // 注册交易 - 带元数据版本
  const {
    mutateAsync: registerWithMetadataAsync,
    isPending: isRegisteringWithMetadata,
    error: registerWithMetadataError,
    reset: resetRegisterWithMetadata
  } = useWriteContract()

  // 设置元数据交易
  const {
    mutateAsync: setMetadataAsync,
    isPending: isSettingMetadata,
    error: setMetadataError,
    reset: resetSetMetadata
  } = useWriteContract()

  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { transactionHash, setTransactionHash, isConfirming, isConfirmed } = useContractTx()

  // 用户在该链上拥有的 Agent 列表。
  // canonical IdentityRegistry 是标准 ERC-721（非 Enumerable），链上无法按 owner 枚举，
  // 改由网关的索引库按 owner 过滤读取（`/api/v1/agents?owner=`；沿用市场可见性，
  // 即只返回已上架的 Agent —— 订阅计划本就只针对上架 Agent）。
  const {
    data: ownedAgentIds,
    refetch: refetchAgentsQuery,
    error: agentsError,
  } = useQuery({
    queryKey: ['agent-registry-owned', chain, address?.toLowerCase()],
    enabled: !!address && isConnected,
    staleTime: 0,
    refetchInterval: 30_000,
    queryFn: async (): Promise<number[]> => {
      const ids: number[] = []
      const pageSize = 100
      for (let page = 1; page <= 5; page += 1) {
        const params = new URLSearchParams({
          chain,
          owner: address as string,
          page: String(page),
          pageSize: String(pageSize),
        })
        const res = await fetch(`${GATEWAY_URL}/api/v1/agents?${params.toString()}`)
        if (!res.ok) throw new Error(`Gateway returned ${res.status}`)
        const json = (await res.json()) as { agents?: Array<{ id: number }>; total?: number }
        const rows = json.agents ?? []
        ids.push(...rows.map((a) => Number(a.id)))
        const total = Number(json.total ?? 0)
        if (rows.length < pageSize || ids.length >= total) break
      }
      return Array.from(new Set(ids))
    },
  })

  // 检查 Agent 是否存在（canonical 无 agentExists：ownerOf 对不存在的 token 会 revert）
  const checkAgentExists = useCallback(async (agentId: number): Promise<boolean> => {
    try {
      if (!agentId || agentId <= 0) {
        return false
      }

      if (!registryPublicClient) {
        return false
      }

      await registryPublicClient.readContract({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'ownerOf',
        args: [BigInt(agentId)],
      })

      return true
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
                        (agentsError as Error | null)

    if (currentError) {
      setError(currentError)
    }
  }, [
    registerWithoutURIError, registerWithURIError, registerWithMetadataError,
    setMetadataError, agentsError
  ])

  // 数据同步 Effect（react-query 结构共享保证引用稳定，无需额外去重）
  useEffect(() => {
    setUserAgents(ownedAgentIds ?? [])
  }, [ownedAgentIds])

  // 监听交易确认，主动刷新自有 Agent 列表
  useEffect(() => {
    if (isConfirmed) {
      refetchAgentsQuery()
    }
  }, [isConfirmed, refetchAgentsQuery])

  // 注册函数 - 无参数版本
  const registerAgent = useCallback(async (): Promise<`0x${string}` | undefined> => {
    try {
      if (!isConnected || !address) {
        throw new Error(i18n.t('useAgentRegistry.connectWalletFirst'))
      }

      setError(null)
      const guard = await ensureChain(chain)
      if (!guard.ok) throw new Error(guard.message)

      const hash = await registerWithoutURIAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        chainId,
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithoutURIAsync, setTransactionHash, registryAddress, chainId, ensureChain, chain])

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
      const guard = await ensureChain(chain)
      if (!guard.ok) throw new Error(guard.message)

      const hash = await registerWithURIAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        args: [tokenURI],
        chainId,
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent with tokenURI error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithURIAsync, setTransactionHash, registryAddress, chainId, ensureChain, chain])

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

      // canonical `register(string,(string,bytes)[])` 的元组字段名是 metadataKey/metadataValue
      const formattedMetadata = metadata.map(item => ({
        metadataKey: item.key,
        metadataValue: stringToBytes(item.value)
      })) as readonly {
        readonly metadataKey: string
        readonly metadataValue: `0x${string}`
      }[]

      setError(null)
      const guard = await ensureChain(chain)
      if (!guard.ok) throw new Error(guard.message)

      const hash = await registerWithMetadataAsync({
        address: registryAddress,
        abi: IDENTITY_REGISTRY_ABI,
        functionName: 'register',
        args: [tokenURI, formattedMetadata],
        chainId,
      })

      setTransactionHash(hash)
      return hash
    } catch (err) {
      const error = err instanceof Error ? err : new Error(i18n.t('useAgentRegistry.registerFailed'))
      setError(error)
      console.error('Register agent with metadata error:', err)
      return undefined
    }
  }, [isConnected, address, registerWithMetadataAsync, setTransactionHash, registryAddress, chainId, ensureChain, chain])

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
      const guard = await ensureChain(chain)
      if (!guard.ok) throw new Error(guard.message)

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
  }, [isConnected, address, setMetadataAsync, setTransactionHash, registryAddress, chainId, ensureChain, chain])

  // 重新获取用户 Agents
  const refetchAgents = useCallback(async (): Promise<void> => {
    try {
      await refetchAgentsQuery()
    } catch (err) {
      console.error('Refetch agents error:', err)
    }
  }, [refetchAgentsQuery])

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
    checkAgentExists,
    refetchAgents,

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
    checkAgentExists,
    refetchAgents,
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
