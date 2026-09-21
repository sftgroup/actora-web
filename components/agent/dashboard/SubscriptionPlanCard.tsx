// components/agent/dashboard/SubscriptionPlanCard.tsx
// R7 拆分：单个订阅计划卡片（纯展示组件）
// v2 合约无 updatePlan/deactivatePlan 能力，故不提供编辑/停用操作按钮。
'use client'

import { useTranslation } from 'react-i18next'
import { type SubscriptionPlan, type SubscriptionChain, BillingPeriod } from '../hooks/useSubscription'
import {
  formatPrice,
  getPeriodLabel,
  getTokenSymbol,
  formatTimestamp,
  isPlanDeactivated
} from './subscription-utils'
import { ZERO_ADDRESS } from '../hooks/contract-address'

interface SubscriptionPlanCardProps {
  plan: SubscriptionPlan
  /** 计价币解析必须带链：同一地址在不同链可能是不同代币，符号/精度不可跨链复用 */
  chain: SubscriptionChain
}

export function SubscriptionPlanCard({ plan, chain }: SubscriptionPlanCardProps) {
  const { t } = useTranslation()
  const planDeactivated = isPlanDeactivated(plan)
  // v2 链上计划用 payToken（原生币=ZERO_ADDRESS）；v1 计划回退到 token 字段。
  const payToken = plan.payToken ?? plan.token ?? ZERO_ADDRESS

  return (
    <div
      className={`bg-white rounded-lg shadow-sm border p-6 hover:shadow-md transition-shadow ${
        planDeactivated
          ? 'border-gray-300 bg-gray-50 opacity-75'
          : 'border-gray-200'
      }`}
    >
      <div className="flex justify-between items-start mb-4">
        <div>
          <h4 className={`text-lg font-semibold ${
            planDeactivated ? 'text-gray-500' : 'text-gray-900'
          }`}>
            {plan.name}
            {planDeactivated && (
              <span className="ml-2 text-xs text-gray-500">({t('subscriptionPlanCard.deactivated')})</span>
            )}
          </h4>
          <p className={`text-sm mt-1 ${
            planDeactivated ? 'text-gray-400' : 'text-gray-600'
          }`}>
            {plan.description}
          </p>
        </div>
        <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${
          planDeactivated
            ? 'bg-gray-100 text-gray-800'
            : 'bg-green-100 text-green-800'
        }`}>
          {planDeactivated ? t('subscriptionPlanCard.deactivated') : t('subscriptionPlanCard.active')}
        </span>
      </div>

      <div className={`space-y-3 ${
        planDeactivated ? 'text-gray-500' : ''
      }`}>
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-600">{t('subscriptionPlanCard.price')}</span>
          <span className="font-semibold">
            {formatPrice(plan.price, payToken, chain)}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-600">{t('subscriptionPlanCard.billingPeriod')}</span>
          <span className="text-sm">
            {getPeriodLabel(plan.period, plan.billingPeriod ?? BillingPeriod.Monthly)}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-600">{t('subscriptionPlanCard.token')}</span>
          <span className="text-sm">
            {getTokenSymbol(payToken, chain)}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-600">{t('subscriptionPlanCard.createdAt')}</span>
          <span className="text-xs text-gray-500">
            {formatTimestamp(BigInt(plan.createdAt ?? 0))}
          </span>
        </div>
      </div>
    </div>
  )
}
