// components/agent/dashboard/MetadataEditForm.tsx
// 元数据编辑弹窗
'use client'

import { useTranslation } from 'react-i18next'
import { Plus, XCircle, Info, FileText, RefreshCw } from 'lucide-react'
import type { MetadataEntry } from './hooks/useAgentRegistration'

interface ValidationResult {
  isValid: boolean
  message: string
}

interface AgentMetadataState {
  agentId: number
  metadata: MetadataEntry[]
  existingMetadata: MetadataEntry[]
}

interface MetadataEditFormProps {
  selectedAgentId: number | null
  currentMetadata: MetadataEntry
  setCurrentMetadata: React.Dispatch<React.SetStateAction<MetadataEntry>>
  agentMetadata: AgentMetadataState
  validation: ValidationResult
  isSettingMetadata: boolean
  isConfirming: boolean
  isLoadingMetadata: boolean
  transactionHash: string | undefined
  onSubmit: (e: React.FormEvent) => Promise<void>
  onCancel: () => void
  onAddMetadata: () => void
  onRemoveMetadata: (index: number) => void
  onEditExisting: (index: number) => void
  onRemoveExisting: (index: number) => void
}

export function MetadataEditForm({
  selectedAgentId, currentMetadata, setCurrentMetadata, agentMetadata,
  validation, isSettingMetadata, isConfirming, isLoadingMetadata, transactionHash,
  onSubmit, onCancel, onAddMetadata, onRemoveMetadata, onEditExisting, onRemoveExisting,
}: MetadataEditFormProps) {
  const { t } = useTranslation()
  const isBusy = isSettingMetadata || isConfirming

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-semibold text-gray-900">{t('metadataEditForm.editTitle', { id: selectedAgentId })}</h3>
            <button onClick={onCancel} disabled={isBusy}
              className="p-1 text-gray-400 hover:text-gray-600 transition-colors">
              <XCircle className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={onSubmit} className="space-y-6">
            <div className="bg-blue-50 rounded-xl p-4">
              <div className="flex items-center gap-2 text-blue-800 mb-2">
                <Info className="w-4 h-4" /><span className="text-sm font-medium">{t('metadataEditForm.infoTitle')}</span>
              </div>
              <p className="text-sm text-blue-700">
                {t('metadataEditForm.infoDesc')}
                <strong className="block mt-1">{t('metadataEditForm.tokenUriNote')}</strong>
              </p>
            </div>

            {/* 现有元数据 */}
            {agentMetadata.existingMetadata.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">{t('metadataEditForm.existingMetadata')}</label>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {agentMetadata.existingMetadata.map((meta, index) => (
                    <div key={index} className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
                      <div className="flex-1 grid grid-cols-2 gap-3">
                        <div className="text-sm font-medium text-gray-900 bg-white px-2 py-1 rounded border">{meta.key}</div>
                        <div className="text-sm text-gray-600 bg-white px-2 py-1 rounded border">{meta.value}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => onEditExisting(index)}
                          className="p-1 text-blue-400 hover:text-blue-600 transition-colors" title={t('metadataEditForm.edit')} disabled={isBusy}>
                          <FileText className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => onRemoveExisting(index)}
                          className="p-1 text-red-400 hover:text-red-600 transition-colors" title={t('metadataEditForm.delete')} disabled={isBusy}>
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 加载中 */}
            {isLoadingMetadata && (
              <div className="flex items-center justify-center py-4">
                <div className="flex items-center gap-2 text-gray-600">
                  <RefreshCw className="w-4 h-4 animate-spin" />{t('metadataEditForm.loadingMetadata')}
                </div>
              </div>
            )}

            {/* 添加/修改 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                {currentMetadata.key ? t('metadataEditForm.editMetadata') : t('metadataEditForm.addMetadata')}
              </label>
              <div className="grid grid-cols-2 gap-3 mb-4">
                <input type="text" value={currentMetadata.key}
                  onChange={(e) => setCurrentMetadata(prev => ({ ...prev, key: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                  placeholder={t('metadataEditForm.keyPlaceholder')} disabled={isBusy} />
                <div className="flex gap-2">
                  <input type="text" value={currentMetadata.value}
                    onChange={(e) => setCurrentMetadata(prev => ({ ...prev, value: e.target.value }))}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                    placeholder={t('metadataEditForm.valuePlaceholder')} disabled={isBusy} />
                  <button type="button" onClick={onAddMetadata}
                    className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    disabled={isBusy || !currentMetadata.key.trim() || !currentMetadata.value.trim()}>
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 待保存列表 */}
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {agentMetadata.metadata.map((meta, index) => (
                  <div key={index} className="flex items-center gap-3 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                    <div className="flex-1 grid grid-cols-2 gap-3">
                      <div className="text-sm font-medium text-gray-900 bg-white px-2 py-1 rounded border">{meta.key}</div>
                      <div className="text-sm text-gray-600 bg-white px-2 py-1 rounded border">{meta.value}</div>
                    </div>
                    <button type="button" onClick={() => onRemoveMetadata(index)}
                      className="p-1 text-gray-400 hover:text-red-600 transition-colors" disabled={isBusy}>
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {agentMetadata.metadata.length === 0 && (
                <div className="text-center py-4 border-2 border-dashed border-gray-300 rounded-lg">
                  <FileText className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                  <p className="text-sm text-gray-500">{t('metadataEditForm.noPendingMetadata')}</p>
                </div>
              )}
            </div>

            {/* 交易状态 */}
            {(isSettingMetadata || isConfirming || transactionHash) && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  {(isConfirming || isSettingMetadata) && (
                    <><div className="w-3 h-3 bg-blue-600 rounded-full animate-pulse" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-blue-800">{isConfirming ? t('metadataEditForm.txConfirming') : t('metadataEditForm.submitting')}</p>
                        <p className="text-xs text-blue-600">{isConfirming ? t('metadataEditForm.txConfirmingHint') : t('metadataEditForm.submittingHint')}</p>
                      </div></>
                  )}
                </div>
                {transactionHash && (
                  <div className="mt-2"><p className="text-xs text-blue-600 font-mono break-all">{t('metadataEditForm.txHash', { hash: transactionHash })}</p></div>
                )}
              </div>
            )}

            {/* 验证错误 */}
            {!validation.isValid && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center gap-2 text-red-700">
                  <XCircle className="w-4 h-4" /><span className="text-sm">{validation.message}</span>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
              <button type="button" onClick={onCancel}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors"
                disabled={isBusy}>{t('metadataEditForm.cancel')}</button>
              <button type="submit" disabled={isBusy}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
                {isBusy ? (
                  <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{isConfirming ? t('metadataEditForm.confirming') : t('metadataEditForm.saving')}</>
                ) : (
                  <><FileText className="w-4 h-4" />{t('metadataEditForm.saveMetadata')}</>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
