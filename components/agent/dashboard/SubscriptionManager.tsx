// components/agent/dashboard/SubscriptionManager.tsx
// R7 拆分：主组件（状态 + handlers），展示部分拆至 SubscriptionPlanCard / SubscriptionPlanModal，
// 纯逻辑拆至 subscription-utils
// v2 合约无 updatePlan/deactivatePlan 能力 → 只保留创建计划流程。
'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccount } from 'wagmi'
import { parseUnits } from 'viem'
import {
  CreditCard,
  Plus,
  Users,
  TrendingUp,
  DollarSign,
  CheckCircle,
  XCircle,
  RefreshCw,
  AlertCircle
} from 'lucide-react'
import {
  useSubscription,
  BillingPeriod,
  type SubscriptionChain
} from '../hooks/useSubscription'
import { useOnChainAgentRegistry as useAgentRegistry } from '../hooks/useAgentRegistry'
import {
  validateForm,
  getTokensForChain,
  resolveTokenMeta,
  type PlanFormData,
  type ValidationResult
} from './subscription-utils'
import { SubscriptionPlanCard } from './SubscriptionPlanCard'
import { SubscriptionPlanModal } from './SubscriptionPlanModal'
import { ZERO_ADDRESS } from '../hooks/contract-address'
import { NATIVE_SYMBOL, PUBLIC_CHAINS, DEFAULT_CHAIN_KEY } from '@/lib/contract-addresses'
import { GATEWAY_URL } from '@/lib/gateway'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'

/**
 * 链显示名（与市场页链过滤一致，不引入 i18n）。
 * 只列**对外市场链**（PUBLIC_CHAINS）。
 */
const CHAIN_NAMES: Record<string, string> = {
  bsc: 'BNB Chain',
  ethereum: 'Ethereum',
  base: 'Base',
}

export function SubscriptionManager() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const [chain, setChain] = useState<SubscriptionChain>(DEFAULT_CHAIN_KEY)
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null)
  const [showPlanForm, setShowPlanForm] = useState(false)
  const [formData, setFormData] = useState<PlanFormData>({
    name: '',
    description: '',
    price: 0,
    billingPeriod: BillingPeriod.Monthly,
    token: ZERO_ADDRESS,
    maxUsage: 1000
  })
  const [validation, setValidation] = useState<ValidationResult>({ isValid: true, message: '' })

  const {
    createSubscriptionPlan,
    getAgentPlans,
    getAgentSubscriptionStats,
    agentPlans,
    subscriptionStats,
    isCreatingPlan,
    isConfirming,
    isConfirmed,
    error,
    transactionHash,
    resetState
  } = useSubscription()

  const { userAgents } = useAgentRegistry(chain)

  // 081：美元定价需要网关 JWT（作者签名登录）。lazy：只在卡片改价时触发签名。
  const { accessToken, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })
  const getGatewayToken = useCallback(
    async () => accessToken ?? (await authenticate()),
    [accessToken, authenticate]
  )

  // 取数函数用 useCallback 稳定引用：getAgentPlans / getAgentSubscriptionStats 在 hook 内已是 useCallback 稳定值，
  // 依赖仅收敛为 selectedAgentId / chain 等原始值，列入 effect 依赖不会因取数 setState 自激循环。
  const loadData = useCallback(async () => {
    try {
      if (selectedAgentId) {
        await getAgentPlans(selectedAgentId, chain)
        await getAgentSubscriptionStats(selectedAgentId, chain)
      }
    } catch (error) {
      console.error('Failed to load data:', error)
    }
  }, [selectedAgentId, chain, getAgentPlans, getAgentSubscriptionStats])

  // 切链：重置已选 agent 与表单（agent id 是链内自增的，跨链无意义）
  useEffect(() => {
    setSelectedAgentId(null)
    setFormData(prev => ({ ...prev, token: ZERO_ADDRESS }))
    resetState()
  }, [chain, resetState])

  useEffect(() => {
    if (selectedAgentId) {
      loadData()
    }
  }, [selectedAgentId, loadData])

  useEffect(() => {
    if (isConfirmed && selectedAgentId) {
      loadData()
      resetState()

      if (showPlanForm) {
        setShowPlanForm(false)
        setFormData({
          name: '',
          description: '',
          price: 0,
          billingPeriod: BillingPeriod.Monthly,
          token: ZERO_ADDRESS,
          maxUsage: 1000
        })
      }
    }
  }, [isConfirmed, selectedAgentId, loadData, resetState, showPlanForm])

  useEffect(() => {
    if (formData.name && formData.description && formData.price > 0 && formData.maxUsage > 0) {
      setValidation(validateForm(formData))
    } else {
      setValidation({ isValid: true, message: '' })
    }
  }, [formData])

  const handleSubmitPlan = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!selectedAgentId) {
      alert(t('subscriptionManager.selectAgentPrompt'))
      return
    }

    if (!isConnected || !address) {
      alert(t('subscriptionManager.connectWalletPrompt'))
      return
    }

    const validationResult = validateForm(formData)
    if (!validationResult.isValid) {
      setValidation(validationResult)
      return
    }

    try {
      // 按所选计价币种的精度换算（原生币 18 / USDT·USDC 6 或 18），
      // 与链上 createPlan 的 price 单位（最小精度单位）一致。
      // 用 parseUnits 做十进制字符串换算，避免 Number × 10^decimals 的浮点误差。
      const tokenMeta = resolveTokenMeta(formData.token, chain)
      if (!tokenMeta) throw new Error(`Unsupported pay token: ${formData.token}`)
      const priceInWei = parseUnits(String(formData.price), tokenMeta.decimals)

      // v2 contract only supports createPlan — no update/deactivate path.
      await createSubscriptionPlan(
        selectedAgentId,
        formData.name,
        formData.description,
        formData.token,
        priceInWei,
        formData.billingPeriod,
        formData.maxUsage,
        chain
      )
    } catch (error) {
      console.error('Failed to save plan:', error)
    }
  }

  const handleCancelPlan = () => {
    setShowPlanForm(false)
    setFormData({
      name: '',
      description: '',
      price: 0,
      billingPeriod: BillingPeriod.Monthly,
      token: ZERO_ADDRESS,
      maxUsage: 1000
    })
    setValidation({ isValid: true, message: '' })
    resetState()
  }

  // 计算统计数据
  const totalPlans = agentPlans.length
  const activePlans = agentPlans.filter(plan => plan.active !== false).length
  const deactivatedPlans = agentPlans.filter(plan => plan.active === false).length
  const totalSubscriptions = subscriptionStats ? Number(subscriptionStats.totalSubscriptions) : 0
  const totalRevenue = subscriptionStats ? Number(subscriptionStats.totalRevenue) / 1e18 : 0

  const isFormLoading = isCreatingPlan || isConfirming
  const isFormDisabled = isFormLoading || !validation.isValid

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('subscriptionManager.title')}</h2>
          <p className="text-gray-600 mt-1">{t('subscriptionManager.subtitle')}</p>
        </div>

        <div className="flex items-center gap-3">
          {transactionHash && (
            <div className="flex items-center gap-2 text-sm">
              {isConfirming ? (
                <div className="flex items-center gap-2 text-blue-600">
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-pulse" />
                  {t('subscriptionManager.confirmingTx')}
                </div>
              ) : isConfirmed ? (
                <div className="flex items-center gap-2 text-green-600">
                  <CheckCircle className="w-4 h-4" />
                  {t('subscriptionManager.txConfirmed')}
                </div>
              ) : null}
            </div>
          )}

          <button
            onClick={() => setShowPlanForm(true)}
            className="btn-primary flex items-center gap-2"
            disabled={!selectedAgentId || !isConnected}
          >
            <Plus className="w-4 h-4" />
            {t('subscriptionManager.createPlan')}
          </button>
        </div>
      </div>

      {/* 链选择（对外市场链：BNB Chain / Ethereum / Base） */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-600 mr-1">{t('subscriptionManager.chain')}</span>
        {PUBLIC_CHAINS.map(c => (
          <button
            key={c}
            onClick={() => setChain(c)}
            className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
              chain === c ? 'bg-accent-purple/20 text-accent-purple font-medium' : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            {CHAIN_NAMES[c]}
          </button>
        ))}
      </div>

      {!isConnected && (
        <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
          <div className="flex items-center gap-2 text-yellow-800">
            <XCircle className="w-4 h-4" />
            <span>{t('subscriptionManager.connectWalletFirst')}</span>
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          {t('subscriptionManager.selectAgentLabel')}
        </label>
        <select
          value={selectedAgentId || ''}
          onChange={(e) => setSelectedAgentId(e.target.value ? Number(e.target.value) : null)}
          className="w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          disabled={!isConnected}
        >
          <option value="">{t('subscriptionManager.selectAgentPlaceholder')}</option>
          {userAgents.map((agentId) => (
            <option key={agentId} value={agentId}>
              Agent #{agentId}
            </option>
          ))}
        </select>
      </div>

      {selectedAgentId && isConnected && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <CreditCard className="w-8 h-8 text-blue-600 mr-3" />
                <div>
                  <p className="text-sm font-medium text-gray-600">{t('subscriptionManager.totalPlans')}</p>
                  <p className="text-2xl font-bold text-gray-900">{totalPlans}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <Users className="w-8 h-8 text-green-600 mr-3" />
                <div>
                  <p className="text-sm font-medium text-gray-600">{t('subscriptionManager.activePlans')}</p>
                  <p className="text-2xl font-bold text-gray-900">{activePlans}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <TrendingUp className="w-8 h-8 text-purple-600 mr-3" />
                <div>
                  <p className="text-sm font-medium text-gray-600">{t('subscriptionManager.totalSubscriptions')}</p>
                  <p className="text-2xl font-bold text-gray-900">{totalSubscriptions}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <DollarSign className="w-8 h-8 text-green-600 mr-3" />
                <div>
                  <p className="text-sm font-medium text-gray-600">{t('subscriptionManager.totalRevenue')}</p>
                  <p className="text-2xl font-bold text-gray-900">{totalRevenue.toFixed(4)} {NATIVE_SYMBOL[chain] || NATIVE_SYMBOL[DEFAULT_CHAIN_KEY]}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-gray-900">{t('subscriptionManager.planListTitle')}</h3>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-600">
                {t('subscriptionManager.planSummary', { count: agentPlans.length, active: activePlans, deactivated: deactivatedPlans })}
              </div>
              <button
                onClick={() => selectedAgentId && loadData()}
                className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 disabled:opacity-50"
                disabled={isCreatingPlan}
              >
                <RefreshCw className="w-4 h-4" />
                {t('subscriptionManager.refresh')}
              </button>
            </div>
          </div>

          {agentPlans.length === 0 ? (
            <div className="text-center py-12 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
              <CreditCard className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600 mb-2">{t('subscriptionManager.noPlans')}</p>
              <p className="text-sm text-gray-500 mb-4">{t('subscriptionManager.noPlansDesc')}</p>
              <button
                onClick={() => setShowPlanForm(true)}
                className="btn-primary"
              >
                {t('subscriptionManager.createFirstPlan')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
              {agentPlans.map((plan) => (
                <SubscriptionPlanCard
                  key={plan.planId.toString()}
                  plan={plan}
                  chain={chain}
                  agentId={selectedAgentId}
                  getToken={getGatewayToken}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {showPlanForm && (
        <SubscriptionPlanModal
          formData={formData}
          setFormData={setFormData}
          validation={validation}
          transactionHash={transactionHash}
          isConfirming={isConfirming}
          isConfirmed={isConfirmed}
          isFormLoading={isFormLoading}
          isFormDisabled={isFormDisabled}
          tokens={getTokensForChain(chain)}
          onSubmit={handleSubmitPlan}
          onCancel={handleCancelPlan}
        />
      )}

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <div className="flex items-center gap-2 text-red-700">
            <AlertCircle className="w-4 h-4" />
            <span>{t('subscriptionManager.operationFailed', { message: error.message })}</span>
          </div>
        </div>
      )}
    </div>
  )
}
