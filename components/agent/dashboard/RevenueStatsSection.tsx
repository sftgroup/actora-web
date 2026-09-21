// components/agent/dashboard/RevenueStatsSection.tsx
// 收益统计区（概览卡片 + 分布 + 热门Agent + 支付/订阅状态 + 关键指标）
'use client'

import { useTranslation } from 'react-i18next'
import {
  DollarSign, TrendingUp, Calendar, Wallet, ArrowUp, ArrowDown,
  PieChart, Users
} from 'lucide-react'
import type { RevenueStats, TopAgent, TokenEarnings } from './hooks/useRevenueDisplay'
import { formatCurrency } from './hooks/useRevenueDisplay'
import { NATIVE_SYMBOL } from '@/lib/contract-addresses'

// 收益统计汇总以平台原生币（OxaChain OXA）计价。
const NATIVE_CURRENCY = NATIVE_SYMBOL.oxachain

interface GrowthResult {
  value: number
  type: 'positive' | 'negative' | 'neutral'
}

interface RevenueStatsSectionProps {
  statsData: RevenueStats
  topAgents: TopAgent[]
  tokenEarnings: TokenEarnings[]
  totalGrowth: GrowthResult
  monthlyGrowth: GrowthResult
  weeklyGrowth: GrowthResult
  dailyGrowth: GrowthResult
  formatCurrency: (amount: number, currency: string) => string
  filteredPaymentsCount: number
  filteredSubscriptionsCount: number
}

const statsConfig = (data: RevenueStats, fmt: typeof formatCurrency, currency: string, daily: GrowthResult, weekly: GrowthResult, monthly: GrowthResult, total: GrowthResult) => [
  { name: 'revenueStatsSection.totalEarnings', value: fmt(data.totalEarnings, currency), growth: total, icon: DollarSign, description: 'revenueStatsSection.totalEarningsDesc' },
  { name: 'revenueStatsSection.monthlyEarnings', value: fmt(data.monthlyEarnings, currency), growth: monthly, icon: Calendar, description: 'revenueStatsSection.monthlyEarningsDesc' },
  { name: 'revenueStatsSection.weeklyEarnings', value: fmt(data.weeklyEarnings, currency), growth: weekly, icon: TrendingUp, description: 'revenueStatsSection.weeklyEarningsDesc' },
  { name: 'revenueStatsSection.dailyEarnings', value: fmt(data.dailyEarnings, currency), growth: daily, icon: Wallet, description: 'revenueStatsSection.dailyEarningsDesc' },
]

function GrowthBadge({ growth }: { growth: GrowthResult }) {
  if (growth.value === 0) return null
  return (
    <div className={`flex items-center gap-1 mt-2 text-sm ${growth.type === 'positive' ? 'text-green-600' : growth.type === 'negative' ? 'text-red-600' : 'text-gray-600'}`}>
      {growth.type === 'positive' ? <ArrowUp className="w-3 h-3" /> : growth.type === 'negative' ? <ArrowDown className="w-3 h-3" /> : null}
      {growth.type === 'positive' ? '+' : growth.type === 'negative' ? '-' : ''}{growth.value.toFixed(1)}%
    </div>
  )
}

export function RevenueStatsSection({
  statsData, topAgents, tokenEarnings, totalGrowth, monthlyGrowth, weeklyGrowth, dailyGrowth,
  formatCurrency: fmt, filteredPaymentsCount, filteredSubscriptionsCount,
}: RevenueStatsSectionProps) {
  const { t } = useTranslation()
  const stats = statsConfig(statsData, fmt, NATIVE_CURRENCY, dailyGrowth, weeklyGrowth, monthlyGrowth, totalGrowth)

  return (
    <div className="space-y-6">
      {/* 统计卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <div key={stat.name} className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-all duration-300">
              <div className="flex items-start space-x-4">
                <div className="bg-blue-50 rounded-xl p-3"><Icon className="w-6 h-6 text-blue-600" /></div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-600">{t(stat.name)}</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{stat.value}</p>
                  <p className="text-xs text-gray-500 mt-1">{t(stat.description)}</p>
                  <GrowthBadge growth={stat.growth} />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 收益分布 */}
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <PieChart className="w-5 h-5" />{t('revenueStatsSection.revenueDistribution')}
          </h3>
          <div className="space-y-4">
            {tokenEarnings.map((token) => (
              <div key={token.token} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-blue-500" />
                  <span className="font-medium text-gray-900">{token.symbol}</span>
                </div>
                <div className="text-right">
                  <p className="font-medium text-gray-900">{fmt(token.earnings, token.symbol)}</p>
                  <p className="text-sm text-gray-500">{token.percentage.toFixed(1)}%</p>
                </div>
              </div>
            ))}
            {tokenEarnings.length === 0 && <p className="text-gray-500 text-center py-4">{t('revenueStatsSection.noData')}</p>}
          </div>
        </div>

        {/* 热门Agent */}
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5" />{t('revenueStatsSection.topAgents')}
          </h3>
          <div className="space-y-4">
            {topAgents.map((agent) => (
              <div key={agent.agentId} className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-gray-900">{agent.name}</p>
                  <p className="text-sm text-gray-500">{t('revenueStatsSection.agentUsageSummary', { payments: agent.paymentCount, subscriptions: agent.subscriptionCount })}</p>
                </div>
                <p className="font-semibold text-green-600">{fmt(agent.totalRevenue, NATIVE_CURRENCY)}</p>
              </div>
            ))}
            {topAgents.length === 0 && <p className="text-gray-500 text-center py-4">{t('revenueStatsSection.noData')}</p>}
          </div>
        </div>
      </div>

      {/* 支付状态 */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('revenueStatsSection.paymentStatus')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="text-center p-6 bg-green-50 rounded-xl border border-green-200">
            <p className="text-2xl font-bold text-green-600">{statsData.completedPayments}</p>
            <p className="text-sm text-green-800">{t('revenueStatsSection.completed')}</p>
          </div>
          <div className="text-center p-6 bg-yellow-50 rounded-xl border border-yellow-200">
            <p className="text-2xl font-bold text-yellow-600">{statsData.pendingPayments}</p>
            <p className="text-sm text-yellow-800">{t('revenueStatsSection.pending')}</p>
          </div>
          <div className="text-center p-6 bg-red-50 rounded-xl border border-red-200">
            <p className="text-2xl font-bold text-red-600">{statsData.failedPayments}</p>
            <p className="text-sm text-red-800">{t('revenueStatsSection.failed')}</p>
          </div>
        </div>
      </div>

      {/* 订阅状态 */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('revenueStatsSection.subscriptionStatus')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="text-center p-6 bg-green-50 rounded-xl border border-green-200">
            <p className="text-2xl font-bold text-green-600">{statsData.activeSubscriptions}</p>
            <p className="text-sm text-green-800">{t('revenueStatsSection.activeSubscriptions')}</p>
          </div>
          <div className="text-center p-6 bg-blue-50 rounded-xl border border-blue-200">
            <p className="text-2xl font-bold text-blue-600">{statsData.totalSubscriptions}</p>
            <p className="text-sm text-blue-800">{t('revenueStatsSection.totalSubscriptions')}</p>
          </div>
        </div>
      </div>

      {/* 关键指标 */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">{t('revenueStatsSection.keyMetrics')}</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div className="bg-gray-50 rounded-xl p-4">
            <p className="text-2xl font-bold text-gray-900">
              {statsData.completedPayments > 0 ? (statsData.paymentRevenue / statsData.completedPayments).toFixed(4) : '0'}
            </p>
            <p className="text-sm text-gray-600">{t('revenueStatsSection.avgPayment')}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-4">
            <p className="text-2xl font-bold text-gray-900">
              {filteredPaymentsCount > 0 ? ((statsData.completedPayments / filteredPaymentsCount) * 100).toFixed(0) : '0'}%
            </p>
            <p className="text-sm text-gray-600">{t('revenueStatsSection.paymentSuccessRate')}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-4">
            <p className="text-2xl font-bold text-gray-900">{filteredPaymentsCount + filteredSubscriptionsCount}</p>
            <p className="text-sm text-gray-600">{t('revenueStatsSection.totalTransactions')}</p>
          </div>
          <div className="bg-gray-50 rounded-xl p-4">
            <p className="text-2xl font-bold text-gray-900">{topAgents.length}</p>
            <p className="text-sm text-gray-600">{t('revenueStatsSection.activeAgents')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
