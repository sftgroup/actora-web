// components/agent/dashboard/EndpointManager.tsx
// R7 拆分：主组件（状态 + handlers），展示部分拆至 EndpointCard / EndpointFormModal，
// 纯逻辑拆至 endpoint-utils / endpoint-status
'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount } from 'wagmi'
import {
  Globe,
  Plus,
  CheckCircle,
  RefreshCw,
  XCircle
} from 'lucide-react'
import { useMultiEndpoint, type Endpoint } from '../hooks/useMultiEndpoint'
import { useOnChainAgentRegistry as useAgentRegistry } from '../hooks/useAgentRegistry'
import { checkEndpointStatus } from './endpoint-status'
import {
  validateForm,
  type EndpointFormData,
  type EndpointTestResult,
  type ValidationResult
} from './endpoint-utils'
import { EndpointCard } from './EndpointCard'
import { EndpointFormModal } from './EndpointFormModal'

export function EndpointManager() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | null>(null)
  const [testingEndpoint, setTestingEndpoint] = useState<number | null>(null)
  const [testResults, setTestResults] = useState<Record<number, EndpointTestResult>>({})
  const [formData, setFormData] = useState<EndpointFormData>({
    name: '',
    endpointType: 'API',
    protocol: 'HTTP',
    url: '',
    description: ''
  })
  const [validation, setValidation] = useState<ValidationResult>({ isValid: true, message: '' })
  const [endpointStatuses, setEndpointStatuses] = useState<Record<number, string>>({})

  const {
    createEndpoint,
    updateEndpoint,
    deactivateEndpoint,
    addProtocolSupport,
    getAgentEndpoints,
    getActiveAgentEndpoints,
    getSupportedProtocols,
    getProtocolConfig,
    getAgentEndpointStats,
    agentEndpoints,
    activeAgentEndpoints,
    supportedProtocols,
    endpointStats,
    isCreatingEndpoint,
    isUpdatingEndpoint,
    isDeactivatingEndpoint,
    isAddingProtocolSupport,
    isConfirming,
    isConfirmed,
    error,
    transactionHash,
    refetchData,
    resetState
  } = useMultiEndpoint()

  const { userAgents, refetchAgents } = useAgentRegistry()

  // useMultiEndpoint 的 getAgentEndpoints / getAgentEndpointStats 内部依赖 agentEndpoints / endpointStats 状态，
  // 每次取数 setState 后二者身份都会变化；若直接列入下方 useCallback 依赖，会让 effect 随 loadEndpoints 变化
  // 再次取数 → 自激循环。故用 ref 保存其最新引用，使 loadEndpoints 保持稳定身份（语义不变，仍调用最新实现）。
  const getAgentEndpointsRef = useRef(getAgentEndpoints)
  const getAgentEndpointStatsRef = useRef(getAgentEndpointStats)
  getAgentEndpointsRef.current = getAgentEndpoints
  getAgentEndpointStatsRef.current = getAgentEndpointStats

  const loadEndpoints = useCallback(async (agentId: number) => {
    try {
      await Promise.all([
        getAgentEndpointsRef.current(agentId),
        getAgentEndpointStatsRef.current(agentId)
      ])
    } catch (error) {
      console.error('Failed to load endpoints:', error)
    }
  }, [])

  // updateEndpointStatuses 依赖 agentEndpoints / testResults；其内部只 setEndpointStatuses，
  // 不会反过来改动这两个依赖，故列入 effect 依赖后不会自激循环。
  const updateEndpointStatuses = useCallback(async () => {
    const newStatuses: Record<number, string> = {}

    for (const endpoint of agentEndpoints) {
      const endpointId = Number(endpoint.endpointId)

      if (!endpoint.isActive) {
        newStatuses[endpointId] = 'inactive'
        continue
      }

      const testResult = testResults[endpointId]
      if (testResult) {
        newStatuses[endpointId] = testResult.success ? 'running' : 'connection_failed'
        continue
      }

      try {
        const status = await checkEndpointStatus(endpoint)
        newStatuses[endpointId] = status
      } catch (error) {
        console.error(`Failed to check endpoint ${endpointId} status:`, error)
        newStatuses[endpointId] = 'unknown'
      }
    }

    setEndpointStatuses(newStatuses)
  }, [agentEndpoints, testResults])

  useEffect(() => {
    if (selectedAgentId) {
      loadEndpoints(selectedAgentId)
    }
  }, [selectedAgentId, loadEndpoints])

  useEffect(() => {
    if (isConfirmed && selectedAgentId) {
      loadEndpoints(selectedAgentId)
      resetState()

      if (showForm) {
        setShowForm(false)
        setEditingEndpoint(null)
        setFormData({
          name: '',
          endpointType: 'API',
          protocol: 'HTTP',
          url: '',
          description: ''
        })
      }
    }
  }, [isConfirmed, selectedAgentId, loadEndpoints, resetState, showForm])

  useEffect(() => {
    if (agentEndpoints && agentEndpoints.length > 0) {
      updateEndpointStatuses()
    }
  }, [agentEndpoints, updateEndpointStatuses])

  useEffect(() => {
    if (formData.name && formData.url) {
      setValidation(validateForm(formData))
    } else {
      setValidation({ isValid: true, message: '' })
    }
  }, [formData])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!selectedAgentId) {
      alert(t('endpointManager.selectAgentPrompt'))
      return
    }

    if (!isConnected || !address) {
      alert(t('endpointManager.connectWalletFirst'))
      return
    }

    const validationResult = validateForm(formData)
    if (!validationResult.isValid) {
      setValidation(validationResult)
      return
    }

    try {
      if (editingEndpoint) {
        await updateEndpoint(
          Number(editingEndpoint.endpointId),
          formData.name,
          formData.endpointType,
          formData.protocol,
          formData.url,
          formData.description
        )
      } else {
        await createEndpoint(
          selectedAgentId,
          formData.name,
          formData.endpointType,
          formData.protocol,
          formData.url,
          formData.description
        )
      }

    } catch (error) {
      console.error('Failed to save endpoint:', error)
    }
  }

  const handleEdit = (endpoint: Endpoint) => {
    setEditingEndpoint(endpoint)
    setFormData({
      name: endpoint.name,
      endpointType: endpoint.endpointType,
      protocol: endpoint.protocol,
      url: endpoint.url,
      description: endpoint.description
    })
    setShowForm(true)
    setValidation({ isValid: true, message: '' })
  }

  const handleDelete = async (endpoint: Endpoint) => {
    if (!window.confirm(t('endpointManager.confirmDelete', { name: endpoint.name }))) {
      return
    }

    if (!selectedAgentId) {
      alert(t('endpointManager.selectAgentPrompt'))
      return
    }

    try {
      await deactivateEndpoint(Number(endpoint.endpointId))
    } catch (error) {
      console.error('Failed to delete endpoint:', error)
    }
  }

  const handleToggleStatus = async (endpoint: Endpoint) => {
    if (!endpoint.isActive) {
      alert(t('endpointManager.deactivatedNoReactivate'))
      return
    }

    try {
      await deactivateEndpoint(Number(endpoint.endpointId))
    } catch (error) {
      console.error('Failed to deactivate endpoint:', error)
    }
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditingEndpoint(null)
    setFormData({
      name: '',
      endpointType: 'API',
      protocol: 'HTTP',
      url: '',
      description: ''
    })
    setValidation({ isValid: true, message: '' })
    resetState()
  }

  const testEndpoint = async (endpoint: Endpoint) => {
    setTestingEndpoint(Number(endpoint.endpointId))

    try {
      const startTime = Date.now()
      const response = await fetch(endpoint.url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AI-Agent-Endpoint-Manager/1.0'
        },
        signal: AbortSignal.timeout(10000)
      })
      const responseTime = Date.now() - startTime

      const result: EndpointTestResult = {
        success: response.ok,
        responseTime,
        statusCode: response.status
      }

      if (!response.ok) {
        result.error = `HTTP ${response.status}: ${response.statusText}`
      }

      setTestResults(prev => ({
        ...prev,
        [Number(endpoint.endpointId)]: result
      }))

      setEndpointStatuses(prev => ({
        ...prev,
        [Number(endpoint.endpointId)]: result.success ? 'running' : 'connection_failed'
      }))
    } catch (error: any) {
      const result: EndpointTestResult = {
        success: false,
        error: error?.name === 'AbortError' ? t('endpointManager.requestTimeout') : error?.message || t('endpointManager.testFailed')
      }

      setTestResults(prev => ({
        ...prev,
        [Number(endpoint.endpointId)]: result
      }))

      setEndpointStatuses(prev => ({
        ...prev,
        [Number(endpoint.endpointId)]: 'connection_failed'
      }))
    } finally {
      setTestingEndpoint(null)
    }
  }

  const getEndpointStatusColor = (endpoint: Endpoint) => {
    if (!endpoint.isActive) return 'bg-gray-100 text-gray-800'

    const status = endpointStatuses[Number(endpoint.endpointId)]

    switch (status) {
      case 'running':
        return 'bg-green-100 text-green-800'
      case 'connection_failed':
      case 'request_timeout':
      case 'connection_timeout':
      case 'check_failed':
        return 'bg-red-100 text-red-800'
      case 'untested':
        return 'bg-blue-100 text-blue-800'
      case 'HTTP 404':
      case 'HTTP 500':
        return 'bg-orange-100 text-orange-800'
      default:
        return 'bg-yellow-100 text-yellow-800'
    }
  }

  const getEndpointStatusText = (endpoint: Endpoint) => {
    if (!endpoint.isActive) return t('endpointManager.statusInactive')

    const status = endpointStatuses[Number(endpoint.endpointId)]
    if (!status) return t('endpointManager.statusChecking')

    switch (status) {
      case 'running':
        return t('endpointManager.statusHealthy')
      case 'connection_failed':
        return t('endpointManager.statusConnectionFailed')
      case 'request_timeout':
        return t('endpointManager.statusRequestTimeout')
      case 'connection_timeout':
        return t('endpointManager.statusConnectionTimeout')
      case 'check_failed':
        return t('endpointManager.statusCheckFailed')
      case 'untested':
        return t('endpointManager.statusUntested')
      case 'connection_closed':
        return t('endpointManager.statusConnectionClosed')
      case 'unknown':
        return t('endpointManager.statusUnknown')
      default:
        return status
    }
  }

  const isFormLoading = isCreatingEndpoint || isUpdatingEndpoint || isConfirming
  const isFormDisabled = isFormLoading || !validation.isValid

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('endpointManager.title')}</h2>
          <p className="text-gray-600 mt-1">{t('endpointManager.subtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          {transactionHash && (
            <div className="flex items-center gap-2 text-sm">
              {isConfirming ? (
                <div className="flex items-center gap-2 text-blue-600">
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-pulse" />
                  {t('endpointManager.txConfirming')}
                </div>
              ) : isConfirmed ? (
                <div className="flex items-center gap-2 text-green-600">
                  <CheckCircle className="w-4 h-4" />
                  {t('endpointManager.txConfirmed')}
                </div>
              ) : null}
            </div>
          )}

          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50 transition-colors font-medium"
            disabled={!selectedAgentId || !isConnected}
          >
            <Plus className="w-4 h-4" />
            {t('endpointManager.createEndpoint')}
          </button>
        </div>
      </div>

      {/* 连接状态提示 */}
      {!isConnected && (
        <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-xl">
          <div className="flex items-center gap-2 text-yellow-800">
            <XCircle className="w-4 h-4" />
            <span>{t('endpointManager.connectWalletHint')}</span>
          </div>
        </div>
      )}

      {/* Agent选择 */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {t('endpointManager.selectAgent')}
        </label>
        <select
          value={selectedAgentId || ''}
          onChange={(e) => setSelectedAgentId(e.target.value ? Number(e.target.value) : null)}
          className="w-full max-w-md px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
          disabled={!isConnected}
        >
          <option value="">{t('endpointManager.selectAgentPrompt')}</option>
          {userAgents.map((agentId) => (
            <option key={agentId} value={agentId}>
              Agent #{agentId}
            </option>
          ))}
        </select>
      </div>

      {/* 端点统计 */}
      {selectedAgentId && isConnected && endpointStats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="text-2xl font-bold text-gray-900">{endpointStats.totalEndpoints.toString()}</div>
            <div className="text-sm text-gray-600">{t('endpointManager.statTotal')}</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="text-2xl font-bold text-green-600">{endpointStats.activeEndpoints.toString()}</div>
            <div className="text-sm text-gray-600">{t('endpointManager.statActive')}</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="text-2xl font-bold text-blue-600">{endpointStats.httpEndpoints.toString()}</div>
            <div className="text-sm text-gray-600">{t('endpointManager.statHttp')}</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="text-2xl font-bold text-purple-600">{endpointStats.websocketEndpoints.toString()}</div>
            <div className="text-sm text-gray-600">{t('endpointManager.statWebsocket')}</div>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <div className="text-2xl font-bold text-orange-600">{endpointStats.grpcEndpoints.toString()}</div>
            <div className="text-sm text-gray-600">{t('endpointManager.statGrpc')}</div>
          </div>
        </div>
      )}

      {/* 端点列表 */}
      {selectedAgentId && isConnected && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-gray-900">{t('endpointManager.endpointList')}</h3>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-600">
                {t('endpointManager.endpointCount', { count: agentEndpoints.length })}
              </div>
              <button
                onClick={() => selectedAgentId && loadEndpoints(selectedAgentId)}
                className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 disabled:opacity-50 transition-colors"
                disabled={isCreatingEndpoint || isUpdatingEndpoint || isDeactivatingEndpoint}
              >
                <RefreshCw className="w-4 h-4" />
                {t('endpointManager.refresh')}
              </button>
            </div>
          </div>

          {agentEndpoints.length === 0 ? (
            <div className="text-center py-12 bg-gray-50 rounded-xl border-2 border-dashed border-gray-300">
              <Globe className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600 mb-2">{t('endpointManager.noEndpoints')}</p>
              <p className="text-sm text-gray-500 mb-4">{t('endpointManager.noEndpointsHint')}</p>
              <button
                onClick={() => setShowForm(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
              >
                {t('endpointManager.createEndpoint')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6">
              {agentEndpoints.map((endpoint) => {
                const testResult = testResults[Number(endpoint.endpointId)]
                const currentStatus = endpointStatuses[Number(endpoint.endpointId)]

                return (
                  <EndpointCard
                    key={endpoint.endpointId.toString()}
                    endpoint={endpoint}
                    testResult={testResult}
                    statusText={getEndpointStatusText(endpoint)}
                    statusColor={getEndpointStatusColor(endpoint)}
                    currentStatus={currentStatus}
                    isTesting={testingEndpoint === Number(endpoint.endpointId)}
                    isDeactivating={isDeactivatingEndpoint}
                    isUpdating={isUpdatingEndpoint}
                    onTest={testEndpoint}
                    onToggleStatus={handleToggleStatus}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* 端点表单弹窗 */}
      {showForm && (
        <EndpointFormModal
          editingEndpoint={editingEndpoint}
          formData={formData}
          setFormData={setFormData}
          validation={validation}
          transactionHash={transactionHash}
          isConfirming={isConfirming}
          isConfirmed={isConfirmed}
          isFormLoading={isFormLoading}
          isFormDisabled={isFormDisabled}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      )}

      {/* 错误显示 */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
          <div className="flex items-center gap-2 text-red-700">
            <XCircle className="w-4 h-4" />
            <span>{t('endpointManager.operationFailed', { message: error.message })}</span>
          </div>
        </div>
      )}
    </div>
  )
}
