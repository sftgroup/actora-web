// components/agent/hooks/useA2AProtocol.ts
'use client'

import { useWriteContract, useReadContract, useAccount } from 'wagmi'
import { useState, useEffect, useCallback } from 'react'
import i18n from '@/lib/i18n'
import { useContractTx } from '@/hooks/useContractTx'
import { A2A_PROTOCOL_ADDRESS } from '@/lib/contract-addresses'
import {
  A2A_CREATE_TASK_ABI,
  A2A_COMPLETE_TASK_ABI,
  A2A_CREATE_AGENT_CARD_ABI,
  A2A_GET_AGENT_CARD_ABI,
  A2A_REGISTER_SKILL_ABI,
  A2A_ADD_AGENT_SKILL_ABI,
  A2A_GET_AGENT_SKILLS_ABI,
  A2A_GET_ALL_SKILLS_ABI,
} from '@/abis/A2AProtocol'

// 合并后的完整 ABI（读取/写入共用），函数定义统一来自 @/abis/A2AProtocol。
const A2A_PROTOCOL_ABI = [
  A2A_CREATE_AGENT_CARD_ABI,
  A2A_GET_AGENT_CARD_ABI,
  A2A_REGISTER_SKILL_ABI,
  A2A_ADD_AGENT_SKILL_ABI,
  A2A_GET_AGENT_SKILLS_ABI,
  A2A_GET_ALL_SKILLS_ABI,
  A2A_CREATE_TASK_ABI,
  A2A_COMPLETE_TASK_ABI,
] as const

// 导出类型定义
export interface AgentCard {
  cardId: bigint
  agentId: bigint
  name: string
  description: string
  version: string
  capabilities: string[]
  supportedTasks: string[]
  communicationProtocol: string
  authenticationMethod: string
  cardURI: string
  isActive: boolean
  createdAt: bigint
  updatedAt: bigint
  createdBy: `0x${string}`
}

export interface AgentSkill {
  agentId: bigint
  skillId: bigint
  skillEndpoint: string
  version: string
  price: bigint
  priceToken: `0x${string}`
  isActive: boolean
  registeredAt: bigint
}

export interface A2ASkill {
  skillId: bigint
  name: string
  description: string
  inputSchema: string
  outputSchema: string
  requiredCapabilities: string[]
  complexity: bigint
  isActive: boolean
  createdAt: bigint
}

export function useA2AProtocol() {
  const { address } = useAccount()
  const [currentAgentId, setCurrentAgentId] = useState<bigint | null>(null)
  const [agentCard, setAgentCard] = useState<AgentCard | null>(null)
  const [agentSkills, setAgentSkills] = useState<AgentSkill[]>([])
  const [allSkills, setAllSkills] = useState<A2ASkill[]>([])

  // 待刷新卡片所属的 Agent（交易确认后触发 getAgentCard，替代原 setTimeout 轮询）
  const [pendingCardAgentId, setPendingCardAgentId] = useState<number | null>(null)

  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { setTransactionHash, isConfirmed } = useContractTx()

  // 创建Agent卡片
  const {
    writeContractAsync: createAgentCardWrite,
    isPending: isCreatingCard,
    error: createCardError
  } = useWriteContract()

  // 注册技能
  const {
    writeContract: registerSkillWrite,
    isPending: isRegisteringSkill,
    error: registerSkillError
  } = useWriteContract()

  // 添加Agent技能
  const {
    writeContract: addAgentSkillWrite,
    isPending: isAddingSkill,
    error: addSkillError
  } = useWriteContract()

  // 创建任务
  const {
    writeContract: createTaskWrite,
    isPending: isCreatingTask,
    error: createTaskError
  } = useWriteContract()

  // 完成任务
  const {
    writeContract: completeTaskWrite,
    isPending: isCompletingTask,
    error: completeTaskError
  } = useWriteContract()

  // 获取Agent卡片 - 修复：使用 useReadContract 正确获取数据
  const {
    data: agentCardData,
    refetch: refetchAgentCard,
    isPending: isLoadingCard
  } = useReadContract({
    address: A2A_PROTOCOL_ADDRESS,
    abi: A2A_PROTOCOL_ABI,
    functionName: 'getAgentCard',
    args: currentAgentId ? [currentAgentId] : undefined,
    query: {
      enabled: !!currentAgentId,
    },
  })

  // 获取Agent技能 - 修复：使用 useReadContract 正确获取数据
  const {
    data: agentSkillsData,
    refetch: refetchAgentSkills,
    isPending: isLoadingSkills
  } = useReadContract({
    address: A2A_PROTOCOL_ADDRESS,
    abi: A2A_PROTOCOL_ABI,
    functionName: 'getAgentSkills',
    args: currentAgentId ? [currentAgentId] : undefined,
    query: {
      enabled: !!currentAgentId,
    },
  })

  // 获取所有技能 - 修复：使用 useReadContract 正确获取数据
  const {
    data: allSkillsData,
    refetch: refetchAllSkills,
    isPending: isLoadingAllSkills
  } = useReadContract({
    address: A2A_PROTOCOL_ADDRESS,
    abi: A2A_PROTOCOL_ABI,
    functionName: 'getAllSkills',
  })

  // 修复：监听数据变化并更新状态
  useEffect(() => {
    if (agentCardData) {
      setAgentCard(agentCardData as AgentCard)
    } else {
      setAgentCard(null)
    }
  }, [agentCardData])

  useEffect(() => {
    if (agentSkillsData) {
      setAgentSkills(agentSkillsData as AgentSkill[])
    } else {
      setAgentSkills([])
    }
  }, [agentSkillsData])

  useEffect(() => {
    if (allSkillsData) {
      setAllSkills(allSkillsData as A2ASkill[])
    } else {
      setAllSkills([])
    }
  }, [allSkillsData])

  const createAgentCard = async (
    agentId: number,
    name: string,
    description: string,
    version: string,
    capabilities: string[],
    supportedTasks: string[],
    communicationProtocol: string,
    authenticationMethod: string,
    cardURI: string
  ) => {
    if (!address) throw new Error(i18n.t('useA2AProtocol.connectWalletFirst'))

    const hash = await createAgentCardWrite({
      address: A2A_PROTOCOL_ADDRESS,
      abi: A2A_PROTOCOL_ABI,
      functionName: 'createAgentCard',
      args: [
        BigInt(agentId),
        name,
        description,
        version,
        capabilities,
        supportedTasks,
        communicationProtocol,
        authenticationMethod,
        cardURI
      ]
    })

    // 交易确认后自动刷新卡片数据（见下方 isConfirmed effect），不再依赖 setTimeout
    setTransactionHash(hash)
    setPendingCardAgentId(agentId)
  }

  const registerSkill = async (
    name: string,
    description: string,
    inputSchema: string,
    outputSchema: string,
    requiredCapabilities: string[],
    complexity: number
  ) => {
    if (!address) throw new Error(i18n.t('useA2AProtocol.connectWalletFirst'))

    return await registerSkillWrite({
      address: A2A_PROTOCOL_ADDRESS,
      abi: A2A_PROTOCOL_ABI,
      functionName: 'registerSkill',
      args: [
        name,
        description,
        inputSchema,
        outputSchema,
        requiredCapabilities,
        BigInt(complexity)
      ]
    })
  }

  const addAgentSkill = async (
    agentId: number,
    skillId: number,
    skillEndpoint: string,
    version: string,
    price: number,
    priceToken: string
  ) => {
    if (!address) throw new Error(i18n.t('useA2AProtocol.connectWalletFirst'))

    return await addAgentSkillWrite({
      address: A2A_PROTOCOL_ADDRESS,
      abi: A2A_PROTOCOL_ABI,
      functionName: 'addAgentSkill',
      args: [
        BigInt(agentId),
        BigInt(skillId),
        skillEndpoint,
        version,
        BigInt(price),
        priceToken as `0x${string}`
      ]
    })
  }

  const createTask = async (
    agentId: number,
    taskType: string,
    inputData: string
  ) => {
    if (!address) throw new Error(i18n.t('useA2AProtocol.connectWalletFirst'))

    return await createTaskWrite({
      address: A2A_PROTOCOL_ADDRESS,
      abi: A2A_PROTOCOL_ABI,
      functionName: 'createTask',
      args: [
        BigInt(agentId),
        taskType,
        inputData
      ]
    })
  }

  const completeTask = async (
    taskId: number,
    outputData: string,
    status: number
  ) => {
    if (!address) throw new Error(i18n.t('useA2AProtocol.connectWalletFirst'))

    return await completeTaskWrite({
      address: A2A_PROTOCOL_ADDRESS,
      abi: A2A_PROTOCOL_ABI,
      functionName: 'completeTask',
      args: [
        BigInt(taskId),
        outputData,
        BigInt(status)
      ]
    })
  }

  // 修复：简化 getAgentCard 函数，直接设置 currentAgentId 触发 useReadContract
  const getAgentCard = useCallback(async (agentId: number): Promise<AgentCard | null> => {
    try {
      setCurrentAgentId(BigInt(agentId))
      const result = await refetchAgentCard()
      return result.data as AgentCard || null
    } catch (error) {
      console.error('Failed to get agent card:', error)
      return null
    }
  }, [refetchAgentCard])

  // 卡片创建交易确认后刷新卡片数据（替代原 setTimeout(2s) 硬等待）
  useEffect(() => {
    if (isConfirmed && pendingCardAgentId !== null) {
      getAgentCard(pendingCardAgentId)
      setPendingCardAgentId(null)
    }
  }, [isConfirmed, pendingCardAgentId, getAgentCard])

  // 修复：简化 getAgentSkills 函数
  const getAgentSkills = async (agentId: number): Promise<AgentSkill[]> => {
    try {
      setCurrentAgentId(BigInt(agentId))
      const result = await refetchAgentSkills()
      return (result.data as AgentSkill[]) || []
    } catch (error) {
      console.error('Failed to get agent skills:', error)
      return []
    }
  }

  // 修复：简化 getAllSkills 函数
  const getAllSkills = async (): Promise<A2ASkill[]> => {
    try {
      const result = await refetchAllSkills()
      return (result.data as A2ASkill[]) || []
    } catch (error) {
      console.error('Failed to get all skills:', error)
      return []
    }
  }

  return {
    // Agent卡片功能
    createAgentCard,
    getAgentCard,
    agentCard, // 修复：直接返回卡片数据
    isCreatingCard,
    createCardError,

    // 技能功能
    registerSkill,
    addAgentSkill,
    getAgentSkills,
    getAllSkills,
    agentSkills, // 修复：直接返回技能数据
    allSkills,   // 修复：直接返回所有技能数据

    // 任务功能
    createTask,
    completeTask,
    isCreatingTask,
    isCompletingTask,

    // 状态
    isLoading: isCreatingCard || isLoadingCard || isLoadingSkills || isLoadingAllSkills || isRegisteringSkill || isAddingSkill,
    error: createCardError || registerSkillError || addSkillError || createTaskError || completeTaskError
  }
}
