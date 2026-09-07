// components/agent/dashboard/configuration-utils.ts
// R7 拆分：ConfigurationManager 的类型、常量与纯函数（供主组件与子组件引用）
import { ConfigDataType } from '../hooks/useConfiguration'
import i18n from '@/lib/i18n'

export interface ConfigFormData {
  configKey: string
  configValue: string
  dataType: ConfigDataType
  description: string
}

export interface ValidationResult {
  isValid: boolean
  message: string
}

export const CONFIG_EXAMPLES = [
  {
    key: 'api_key',
    value: 'your_api_key_here',
    type: ConfigDataType.String,
    description: 'configurationUtils.exampleApiKey',
    example: 'REDACTED_API_KEY'
  },
  {
    key: 'service_endpoint',
    value: 'https://api.example.com/v1',
    type: ConfigDataType.String,
    description: 'configurationUtils.exampleServiceEndpoint',
    example: 'https://api.openai.com/v1'
  },
  {
    key: 'timeout_ms',
    value: '5000',
    type: ConfigDataType.Number,
    description: 'configurationUtils.exampleTimeout',
    example: '30000'
  },
  {
    key: 'max_retries',
    value: '3',
    type: ConfigDataType.Number,
    description: 'configurationUtils.exampleMaxRetries',
    example: '5'
  },
  {
    key: 'debug_mode',
    value: 'false',
    type: ConfigDataType.Boolean,
    description: 'configurationUtils.exampleDebugMode',
    example: 'true'
  },
  {
    key: 'allowed_domains',
    value: '["example.com", "api.com"]',
    type: ConfigDataType.Array,
    description: 'configurationUtils.exampleAllowedDomains',
    example: '["openai.com", "github.com"]'
  },
  {
    key: 'request_headers',
    value: '{"Content-Type": "application/json"}',
    type: ConfigDataType.Object,
    description: 'configurationUtils.exampleRequestHeaders',
    example: '{"Authorization": "Bearer token", "User-Agent": "MyApp/1.0"}'
  }
]

export const DATA_TYPES = [
  { value: ConfigDataType.String, label: 'configurationUtils.dataTypeString' },
  { value: ConfigDataType.Number, label: 'configurationUtils.dataTypeNumber' },
  { value: ConfigDataType.Boolean, label: 'configurationUtils.dataTypeBoolean' },
  { value: ConfigDataType.Array, label: 'configurationUtils.dataTypeArray' },
  { value: ConfigDataType.Object, label: 'configurationUtils.dataTypeObject' }
]

export const validateForm = (
  formData: ConfigFormData,
  validateConfigValue: (value: string, type: ConfigDataType) => boolean
): ValidationResult => {
  if (!formData.configKey.trim()) {
    return { isValid: false, message: i18n.t('configurationUtils.configKeyRequired') }
  }

  if (!formData.configValue.trim()) {
    return { isValid: false, message: i18n.t('configurationUtils.configValueRequired') }
  }

  if (!validateConfigValue(formData.configValue, formData.dataType)) {
    switch (formData.dataType) {
      case ConfigDataType.Number:
        return { isValid: false, message: i18n.t('configurationUtils.numberValid') }
      case ConfigDataType.Boolean:
        return { isValid: false, message: i18n.t('configurationUtils.booleanValid') }
      case ConfigDataType.Array:
        return { isValid: false, message: i18n.t('configurationUtils.arrayValid') }
      case ConfigDataType.Object:
        return { isValid: false, message: i18n.t('configurationUtils.objectValid') }
      default:
        return { isValid: false, message: i18n.t('configurationUtils.invalidFormat') }
    }
  }

  return { isValid: true, message: '' }
}

export const isSensitiveConfigKey = (configKey: string): boolean => {
  return configKey.toLowerCase().includes('key') ||
         configKey.toLowerCase().includes('secret') ||
         configKey.toLowerCase().includes('password') ||
         configKey.toLowerCase().includes('token')
}

export const getDataTypeLabel = (dataType: ConfigDataType): string => {
  const type = DATA_TYPES.find(t => t.value === dataType)
  return type ? i18n.t(type.label) : dataType
}

export const formatConfigValue = (value: string, dataType: ConfigDataType): string => {
  try {
    switch (dataType) {
      case ConfigDataType.Array:
      case ConfigDataType.Object:
        return JSON.stringify(JSON.parse(value), null, 2)
      case ConfigDataType.Boolean:
        return value === 'true' ? i18n.t('configurationUtils.yes') : i18n.t('configurationUtils.no')
      case ConfigDataType.Number:
        return Number(value).toLocaleString()
      default:
        return value
    }
  } catch {
    return value
  }
}

export const getConfigValuePreview = (value: string, dataType: ConfigDataType, configKey: string, isValueVisible: boolean): string => {
  const isSensitive = isSensitiveConfigKey(configKey)

  if (isSensitive && !isValueVisible) {
    return '••••••••'
  }

  try {
    switch (dataType) {
      case ConfigDataType.Array:
        const arr = JSON.parse(value)
        return i18n.t('configurationUtils.arrayPreview', { count: arr.length })
      case ConfigDataType.Object:
        const obj = JSON.parse(value)
        return i18n.t('configurationUtils.objectPreview', { count: Object.keys(obj).length })
      case ConfigDataType.Boolean:
        return value === 'true' ? i18n.t('configurationUtils.yes') : i18n.t('configurationUtils.no')
      case ConfigDataType.Number:
        return Number(value).toLocaleString()
      default:
        return value.length > 50 ? `${value.substring(0, 50)}...` : value
    }
  } catch {
    return value
  }
}
