// components/agent/dashboard/AgentCardForm.tsx
// 卡片创建/编辑弹窗
'use client'

import { Plus, Upload, AlertCircle, ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface AgentCardFormData {
  name: string
  description: string
  version: string
  capabilities: string[]
  supportedTasks: string[]
  communicationProtocol: string
  authenticationMethod: string
  cardURI: string
}

interface ValidationResult {
  isValid: boolean
  message: string
}

interface AgentCardFormProps {
  editingCard: { name: string } | null
  formData: AgentCardFormData
  setFormData: React.Dispatch<React.SetStateAction<AgentCardFormData>>
  currentCapability: string
  setCurrentCapability: (v: string) => void
  currentTask: string
  setCurrentTask: (v: string) => void
  validation: ValidationResult
  isUploading: boolean
  isFormLoading: boolean
  isFormDisabled: boolean
  onSubmit: (e: React.FormEvent) => Promise<void>
  onCancel: () => void
  onUploadToIPFS: () => Promise<void>
  onAddCapability: () => void
  onRemoveCapability: (index: number) => void
  onAddTask: () => void
  onRemoveTask: (index: number) => void
}

export function AgentCardForm({
  editingCard, formData, setFormData, currentCapability, setCurrentCapability,
  currentTask, setCurrentTask, validation, isUploading, isFormLoading,
  isFormDisabled, onSubmit, onCancel, onUploadToIPFS,
  onAddCapability, onRemoveCapability, onAddTask, onRemoveTask,
}: AgentCardFormProps) {
  const { t } = useTranslation()
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-6">
            <button onClick={onCancel} className="p-1 text-gray-400 hover:text-gray-600 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h3 className="text-xl font-semibold text-gray-900">
              {editingCard ? t('agentCardForm.editTitle') : t('agentCardForm.createTitle')}
            </h3>
          </div>

          <form onSubmit={onSubmit} className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 基础信息 */}
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">{t('agentCardForm.cardName')}</label>
                  <input
                    type="text" value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder={t('agentCardForm.cardNamePlaceholder')} required disabled={isFormLoading}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">{t('agentCardForm.description')}</label>
                  <textarea
                    value={formData.description} rows={4}
                    onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder={t('agentCardForm.descriptionPlaceholder')} required disabled={isFormLoading}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">{t('agentCardForm.version')}</label>
                    <input
                      type="text" value={formData.version}
                      onChange={(e) => setFormData(prev => ({ ...prev, version: e.target.value }))}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                      placeholder="1.0.0" disabled={isFormLoading}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">{t('agentCardForm.communicationProtocol')}</label>
                    <select
                      value={formData.communicationProtocol}
                      onChange={(e) => setFormData(prev => ({ ...prev, communicationProtocol: e.target.value }))}
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                      disabled={isFormLoading}
                    >
                      <option value="HTTP">{t('agentCardForm.protocolHttp')}</option>
                      <option value="WebSocket">WebSocket</option>
                      <option value="gRPC">gRPC</option>
                      <option value="A2A">{t('agentCardForm.protocolA2A')}</option>
                      <option value="Custom">{t('agentCardForm.customProtocol')}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">{t('agentCardForm.authenticationMethod')}</label>
                  <select
                    value={formData.authenticationMethod}
                    onChange={(e) => setFormData(prev => ({ ...prev, authenticationMethod: e.target.value }))}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    disabled={isFormLoading}
                  >
                    <option value="API Key">{t('agentCardForm.authApiKey')}</option>
                    <option value="OAuth">OAuth 2.0</option>
                    <option value="JWT">{t('agentCardForm.authJwt')}</option>
                    <option value="Wallet">{t('agentCardForm.authWallet')}</option>
                    <option value="None">{t('agentCardForm.authNone')}</option>
                  </select>
                </div>
              </div>

              {/* 能力配置 */}
              <div className="space-y-6">
                {/* 能力标签 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-3">{t('agentCardForm.capabilities')}</label>
                  <div className="flex gap-2 mb-3">
                    <input
                      type="text" value={currentCapability}
                      onChange={(e) => setCurrentCapability(e.target.value)}
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                      placeholder={t('agentCardForm.capabilityPlaceholder')} disabled={isFormLoading}
                      onKeyPress={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAddCapability() } }}
                    />
                    <button type="button" onClick={onAddCapability}
                      className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors font-medium"
                      disabled={isFormLoading || !currentCapability.trim()}>{t('agentCardForm.add')}</button>
                  </div>
                  <div className="flex flex-wrap gap-2 min-h-12">
                    {formData.capabilities.map((capability, index) => (
                      <span key={index} className="inline-flex items-center gap-2 px-3 py-2 bg-blue-100 text-blue-800 rounded-lg text-sm font-medium">
                        {capability}
                        <button type="button" onClick={() => onRemoveCapability(index)}
                          className="text-blue-600 hover:text-blue-800 transition-colors" disabled={isFormLoading}>×</button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* 支持任务 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-3">{t('agentCardForm.supportedTasks')}</label>
                  <div className="flex gap-2 mb-3">
                    <input
                      type="text" value={currentTask}
                      onChange={(e) => setCurrentTask(e.target.value)}
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                      placeholder={t('agentCardForm.taskPlaceholder')} disabled={isFormLoading}
                      onKeyPress={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAddTask() } }}
                    />
                    <button type="button" onClick={onAddTask}
                      className="px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors font-medium"
                      disabled={isFormLoading || !currentTask.trim()}>{t('agentCardForm.add')}</button>
                  </div>
                  <div className="flex flex-wrap gap-2 min-h-12">
                    {formData.supportedTasks.map((task, index) => (
                      <span key={index} className="inline-flex items-center gap-2 px-3 py-2 bg-green-100 text-green-800 rounded-lg text-sm font-medium">
                        {task}
                        <button type="button" onClick={() => onRemoveTask(index)}
                          className="text-green-600 hover:text-green-800 transition-colors" disabled={isFormLoading}>×</button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* IPFS上传 */}
                <div className="border-t pt-6">
                  <div className="flex justify-between items-center mb-3">
                    <label className="block text-sm font-medium text-gray-700">{t('agentCardForm.cardUri')}</label>
                    <button type="button" onClick={onUploadToIPFS}
                      disabled={isUploading || !formData.name || !formData.description || isFormLoading}
                      className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors text-sm font-medium">
                      <Upload className="w-4 h-4" />{isUploading ? t('agentCardForm.uploading') : t('agentCardForm.uploadToIpfs')}
                    </button>
                  </div>
                  <input
                    type="text" value={formData.cardURI}
                    onChange={(e) => setFormData(prev => ({ ...prev, cardURI: e.target.value }))}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors font-mono text-sm"
                    placeholder={t('agentCardForm.uriPlaceholder')} required disabled={isFormLoading}
                  />
                  <p className="text-xs text-gray-500 mt-2">{t('agentCardForm.uploadHint')}</p>
                </div>
              </div>
            </div>

            {/* 验证错误 */}
            {!validation.isValid && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center gap-2 text-red-700">
                  <AlertCircle className="w-5 h-5" />
                  <span className="font-medium">{validation.message}</span>
                </div>
              </div>
            )}

            {/* 表单操作 */}
            <div className="flex justify-end gap-4 pt-6 border-t border-gray-200">
              <button type="button" onClick={onCancel}
                className="px-6 py-3 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors font-medium"
                disabled={isFormLoading}>{t('agentCardForm.cancel')}</button>
              <button type="submit" disabled={isFormDisabled}
                className="flex items-center gap-2 px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
                {isFormLoading ? (
                  <><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />{t('agentCardForm.saving')}</>
                ) : (
                  <><Plus className="w-5 h-5" />{editingCard ? t('agentCardForm.updateCard') : t('agentCardForm.createCard')}</>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
