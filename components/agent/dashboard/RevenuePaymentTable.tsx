// components/agent/dashboard/RevenuePaymentTable.tsx
// 支付记录 + 订阅记录表格
'use client'

import { useTranslation } from 'react-i18next'
import { CreditCard, FileText } from 'lucide-react'
import type { Payment, Subscription } from './hooks/useRevenueDisplay'
import { shortAddress } from '@/lib/format'
import { ZERO_ADDRESS } from '@/lib/contract-addresses'

interface RevenuePaymentTableProps {
  filteredPayments: Payment[]
  filteredSubscriptions: Subscription[]
  formatCurrency: (amount: number, currency: string) => string
  formatDate: (timestamp: bigint) => string
  getTokenSymbol: (address: string) => string
  getPaymentStatusDisplay: (status: number) => { text: string; color: string }
  getSubscriptionStatusDisplay: (status: number) => { text: string; color: string }
}

export function RevenuePaymentTable({
  filteredPayments, filteredSubscriptions, formatCurrency, formatDate,
  getTokenSymbol, getPaymentStatusDisplay, getSubscriptionStatusDisplay,
}: RevenuePaymentTableProps) {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      {/* 支付记录 */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-gray-900">{t('revenuePaymentTable.paymentRecords')}</h3>
            <p className="text-sm text-gray-600">{t('revenuePaymentTable.recordCount', { count: filteredPayments.length })}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          {filteredPayments.length > 0 ? (
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.paymentId')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.agent')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.amount')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.status')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.time')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.client')}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredPayments.map((payment) => {
                  const statusInfo = getPaymentStatusDisplay(payment.status)
                  return (
                    <tr key={payment.paymentId.toString()}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">#{payment.paymentId.toString()}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">Agent #{payment.agentId.toString()}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {formatCurrency(Number(payment.amount) / 1e18, getTokenSymbol(payment.token))}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${statusInfo.color}`}>{statusInfo.text}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(payment.createdAt)}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {shortAddress(payment.client, { lead: 8, tail: 6 })}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <div className="text-center py-12">
              <CreditCard className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">{t('revenuePaymentTable.noPayments')}</p>
            </div>
          )}
        </div>
      </div>

      {/* 订阅记录 */}
      <div className="bg-white rounded-xl border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-gray-900">{t('revenuePaymentTable.subscriptionRecords')}</h3>
            <p className="text-sm text-gray-600">{t('revenuePaymentTable.recordCount', { count: filteredSubscriptions.length })}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          {filteredSubscriptions.length > 0 ? (
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.subscriptionId')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.agent')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.totalPaid')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.status')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.startTime')}</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{t('revenuePaymentTable.nextBilling')}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredSubscriptions.map((subscription) => {
                  const statusInfo = getSubscriptionStatusDisplay(subscription.status)
                  return (
                    <tr key={subscription.subscriptionId.toString()}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">#{subscription.subscriptionId.toString()}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">Agent #{subscription.agentId.toString()}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {formatCurrency(Number(subscription.totalPaid || 0) / 1e18, getTokenSymbol(ZERO_ADDRESS))}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${statusInfo.color}`}>{statusInfo.text}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(BigInt(subscription.startDate || 0))}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(BigInt(subscription.nextBillingDate || 0))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">{t('revenuePaymentTable.noSubscriptions')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
