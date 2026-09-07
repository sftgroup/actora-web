// components/agent/dashboard/ConfigFormModal.tsx
// R7 拆分：配置创建/编辑弹窗（纯展示组件）
'use client'

import { ArrowLeft, CheckCircle, Info, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ConfigDataType, type ConfigEntry } from '../hooks/useConfiguration'
import { CONFIG_EXAMPLES, DATA_TYPES, type ConfigFormData, type ValidationResult } from './configuration-utils'

interface ConfigFormModalProps {
  editingConfig: ConfigEntry | null
  formData: ConfigFormData
  setFormData: React.Dispatch<React.SetStateAction<ConfigFormData>>
  validation: ValidationResult
  showExamples: boolean
  setShowExamples: React.Dispatch<React.SetStateAction<boolean>>
  transactionHash: `0x${string}` | undefined
  isConfirming: boolean
  isConfirmed: boolean
  isFormLoading: boolean
  isFormDisabled: boolean
  onSubmit: (e: React.FormEvent) => void
  onCancel: () => void
  onApplyExample: (example: typeof CONFIG_EXAMPLES[0]) => void
}

export function ConfigFormModal({
  editingConfig,
  formData,
  setFormData,
  validation,
  showExamples,
  setShowExamples,
  transactionHash,
  isConfirming,
  isConfirmed,
  isFormLoading,
  isFormDisabled,
  onSubmit,
  onCancel,
  onApplyExample
}: ConfigFormModalProps) {
  const { t } = useTranslation()
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <button
              onClick={onCancel}
              className="p-1 text-gray-400 hover:text-gray-600 transition-colors"
              disabled={isFormLoading}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h3 className="text-xl font-semibold text-gray-900">
              {editingConfig ? t('configFormModal.editTitle') : t('configFormModal.addTitle')}
            </h3>
          </div>

          {/* 配置提示和示例 */}
          {!editingConfig && (
            <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h4 className="text-sm font-medium text-blue-800 mb-2 flex items-center gap-1">
                    <Info className="w-4 h-4" />
                    {t('configFormModal.configHint')}
                  </h4>
                  <div className="text-sm text-blue-700 space-y-1">
                    <p>{t('configFormModal.hint1')}</p>
                    <p>{t('configFormModal.hint2')}</p>
                    <p>{t('configFormModal.hint3')}</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowExamples(!showExamples)}
                  className="text-sm text-blue-600 hover:text-blue-800 ml-4 whitespace-nowrap transition-colors"
                >
                  {showExamples ? t('configFormModal.hideExamples') : t('configFormModal.viewExamples')}
                </button>
              </div>

              {/* 配置示例 */}
              {showExamples && (
                <div className="mt-3 pt-3 border-t border-blue-200">
                  <h5 className="text-xs font-medium text-blue-800 mb-2">{t('configFormModal.commonExamples')}</h5>
                  <div className="grid grid-cols-1 gap-2 text-xs">
                    {CONFIG_EXAMPLES.map((example, index) => (
                      <button
                        key={index}
                        onClick={() => onApplyExample(example)}
                        className="text-left p-2 bg-white rounded border border-blue-100 hover:bg-blue-100 transition-colors"
                      >
                        <div className="font-medium text-blue-800">{example.key}</div>
                        <div className="text-blue-600">{example.description}</div>
                        <div className="text-blue-500 font-mono mt-1">{example.example}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('configFormModal.configKey')}
              </label>
              <input
                type="text"
                value={formData.configKey}
                onChange={(e) => setFormData(prev => ({ ...prev, configKey: e.target.value }))}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                placeholder={t('configFormModal.configKeyPlaceholder')}
                required
                disabled={isFormLoading || !!editingConfig}
              />
              {editingConfig ? (
                <p className="text-xs text-gray-500 mt-2">{t('configFormModal.configKeyImmutable')}</p>
              ) : (
                <p className="text-xs text-gray-500 mt-2">{t('configFormModal.configKeyFormatHint')}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('configFormModal.configValue')}
              </label>
              <textarea
                value={formData.configValue}
                onChange={(e) => setFormData(prev => ({ ...prev, configValue: e.target.value }))}
                rows={4}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors font-mono text-sm"
                placeholder={t('configFormModal.configValuePlaceholder')}
                required
                disabled={isFormLoading}
              />
              {!validation.isValid ? (
                <p className="text-xs text-red-600 mt-2">{validation.message}</p>
              ) : (
                <p className="text-xs text-gray-500 mt-2">
                  {formData.dataType === ConfigDataType.Array && t('configFormModal.valueHintArray')}
                  {formData.dataType === ConfigDataType.Object && t('configFormModal.valueHintObject')}
                  {formData.dataType === ConfigDataType.Boolean && t('configFormModal.valueHintBoolean')}
                  {formData.dataType === ConfigDataType.Number && t('configFormModal.valueHintNumber')}
                  {formData.dataType === ConfigDataType.String && t('configFormModal.valueHintString')}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('configFormModal.dataTypeLabel')}
                </label>
                <select
                  value={formData.dataType}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    dataType: e.target.value as ConfigDataType
                  }))}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  disabled={isFormLoading}
                >
                  {DATA_TYPES.map(type => (
                    <option key={type.value} value={type.value}>
                      {t(type.label)}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-2">{t('configFormModal.dataTypeHint')}</p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('configFormModal.descLabel')}
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                rows={2}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                placeholder={t('configFormModal.descPlaceholder')}
                disabled={isFormLoading}
              />
              <p className="text-xs text-gray-500 mt-2">{t('configFormModal.descHint')}</p>
            </div>

            {/* 交易状态显示 */}
            {transactionHash && (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <div className="flex items-center gap-2 text-sm text-blue-700">
                  {isConfirming ? (
                    <>
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-pulse" />
                      <span>{t('configFormModal.txConfirming')}</span>
                    </>
                  ) : isConfirmed ? (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>{t('configFormModal.txConfirmed')}</span>
                    </>
                  ) : null}
                </div>
                {transactionHash && (
                  <p className="text-xs text-blue-600 mt-2 font-mono break-all">
                    Tx: {transactionHash}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-4 pt-6 border-t border-gray-200">
              <button
                type="button"
                onClick={onCancel}
                className="px-6 py-3 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors font-medium"
                disabled={isFormLoading}
              >
                {t('configFormModal.cancel')}
              </button>
              <button
                type="submit"
                disabled={isFormDisabled}
                className="flex items-center gap-2 px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
              >
                {isFormLoading ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    {isConfirming ? t('configFormModal.confirming') : t('configFormModal.saving')}
                  </>
                ) : (
                  <>
                    <Save className="w-5 h-5" />
                    {editingConfig ? t('configFormModal.updateConfig') : t('configFormModal.addConfig')}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
