// components/agent/hooks/useMultiEndpoint.ts
// P5 拆分：本文件保留为「公开入口」——对外 API（useMultiEndpoint + 类型导出）与行为完全不变。
// 实现按职责拆到：
//   - ./multi-endpoint-types.ts     类型 / 常量 / 纯工具（R7 已拆）
//   - ./useMultiEndpointReads.ts    端点/协议/统计查询、实时数据、自动刷新
//   - ./useMultiEndpointWrites.ts   端点 CRUD / 协议登记交易、交易确认与错误状态
'use client'

import { useCallback } from 'react'

import { useMultiEndpointReads } from './useMultiEndpointReads'
import { useMultiEndpointWrites } from './useMultiEndpointWrites'
import type { UseMultiEndpointReturn } from './multi-endpoint-types'

// 保持对外 API 兼容（外部消费方从本文件导入类型）
export type { Endpoint, ProtocolConfig, EndpointStats, UseMultiEndpointReturn } from './multi-endpoint-types'

export function useMultiEndpoint(): UseMultiEndpointReturn {
  const reads = useMultiEndpointReads()
  const writes = useMultiEndpointWrites()
  const { resetReadState } = reads
  const { resetWriteState } = writes

  // 重置状态：写侧（错误/交易确认/写合约）与读侧（当前 agent/protocol/搜索条件）分别重置，
  // 与原实现中单个 resetState 的重置集合完全一致。
  const resetState = useCallback((): void => {
    resetWriteState()
    resetReadState()
  }, [resetWriteState, resetReadState])

  return {
    // 端点操作
    createEndpoint: writes.createEndpoint,
    updateEndpoint: writes.updateEndpoint,
    deactivateEndpoint: writes.deactivateEndpoint,
    addProtocolSupport: writes.addProtocolSupport,

    // 查询功能
    getEndpoint: reads.getEndpoint,
    getAgentEndpoints: reads.getAgentEndpoints,
    getActiveAgentEndpoints: reads.getActiveAgentEndpoints,
    getEndpointsByProtocol: reads.getEndpointsByProtocol,
    getSupportedProtocols: reads.getSupportedProtocols,
    getProtocolConfig: reads.getProtocolConfig,
    isProtocolSupported: reads.isProtocolSupported,
    getAgentEndpointStats: reads.getAgentEndpointStats,
    searchEndpoints: reads.searchEndpoints,

    // 实时数据
    agentEndpoints: reads.agentEndpoints,
    activeAgentEndpoints: reads.activeAgentEndpoints,
    endpointsByProtocol: reads.endpointsByProtocol,
    supportedProtocols: reads.supportedProtocols,
    protocolConfig: reads.protocolConfig,
    endpointStats: reads.endpointStats,
    searchResults: reads.searchResults,

    // 状态
    isCreatingEndpoint: writes.isCreatingEndpoint,
    isUpdatingEndpoint: writes.isUpdatingEndpoint,
    isDeactivatingEndpoint: writes.isDeactivatingEndpoint,
    isAddingProtocolSupport: writes.isAddingProtocolSupport,
    isLoading: writes.isLoading,
    error: writes.error,
    transactionHash: writes.transactionHash,
    isConfirming: writes.isConfirming,
    isConfirmed: writes.isConfirmed,

    // 工具函数
    refetchData: reads.refetchData,
    resetState
  }
}
