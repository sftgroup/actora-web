// components/agent/hooks/configuration-utils.ts
// P5 拆分：useConfiguration 的注册表地址常量与纯校验函数（无 React 状态、无副作用）。
import { validateAddress } from './contract-address'
import { ConfigDataType } from './configuration-types'

export const CONFIGURATION_REGISTRY_ADDRESS = validateAddress(process.env.NEXT_PUBLIC_CONFIGURATION_REGISTRY_ADDRESS)

// 验证配置值
export const validateConfigValue = (value: string, dataType: ConfigDataType): boolean => {
  try {
    switch (dataType) {
      case ConfigDataType.String:
        return typeof value === 'string' && value.length > 0

      case ConfigDataType.Number:
        return !isNaN(Number(value)) && isFinite(Number(value))

      case ConfigDataType.Boolean:
        return value === 'true' || value === 'false'

      case ConfigDataType.Array:
        try {
          const parsed = JSON.parse(value)
          return Array.isArray(parsed)
        } catch {
          return false
        }

      case ConfigDataType.Object:
        try {
          const parsed = JSON.parse(value)
          return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        } catch {
          return false
        }

      default:
        return false
    }
  } catch {
    return false
  }
}

// 获取支持的数据类型
export const getSupportedDataTypes = (): ConfigDataType[] => {
  return [
    ConfigDataType.String,
    ConfigDataType.Number,
    ConfigDataType.Boolean,
    ConfigDataType.Array,
    ConfigDataType.Object
  ]
}
