// components/agent/dashboard/endpoint-utils.ts
// R7 拆分：EndpointManager 的类型、常量与纯函数（供主组件与子组件引用）
import { Server, Zap, Globe, Shield, type LucideIcon } from 'lucide-react'
import i18n from '@/lib/i18n'

export interface EndpointFormData {
  name: string
  endpointType: string
  protocol: string
  url: string
  description: string
}

export interface EndpointTestResult {
  success: boolean
  responseTime?: number
  statusCode?: number
  error?: string
}

export interface ValidationResult {
  isValid: boolean
  message: string
}

export const ENDPOINT_TYPES: { value: string; label: string; icon: LucideIcon }[] = [
  { value: 'API', label: 'endpointUtils.typeApi', icon: Server },
  { value: 'WebSocket', label: 'endpointUtils.typeWebSocket', icon: Zap },
  { value: 'gRPC', label: 'endpointUtils.typeGrpc', icon: Globe },
  { value: 'A2A', label: 'endpointUtils.typeA2A', icon: Shield }
]

export const PROTOCOLS: { value: string; label: string }[] = [
  { value: 'HTTP', label: 'HTTP' },
  { value: 'HTTPS', label: 'HTTPS' },
  { value: 'WebSocket', label: 'WebSocket' },
  { value: 'gRPC', label: 'gRPC' },
  { value: 'IPFS', label: 'IPFS' }
]

export const validateForm = (formData: EndpointFormData): ValidationResult => {
  if (!formData.name.trim()) {
    return { isValid: false, message: i18n.t('endpointUtils.endpointNameRequired') }
  }

  if (!formData.endpointType.trim()) {
    return { isValid: false, message: i18n.t('endpointUtils.endpointTypeRequired') }
  }

  if (!formData.protocol.trim()) {
    return { isValid: false, message: i18n.t('endpointUtils.protocolRequired') }
  }

  if (!formData.url.trim()) {
    return { isValid: false, message: i18n.t('endpointUtils.urlRequired') }
  }

  try {
    new URL(formData.url)
  } catch {
    return { isValid: false, message: i18n.t('endpointUtils.invalidUrl') }
  }

  return { isValid: true, message: '' }
}

export const formatTimestamp = (timestamp: bigint): string => {
  return new Date(Number(timestamp) * 1000).toLocaleDateString('zh-CN')
}

export const getEndpointTypeIcon = (type: string): LucideIcon => {
  const endpointType = ENDPOINT_TYPES.find(t => t.value === type)
  return endpointType ? endpointType.icon : Globe
}
