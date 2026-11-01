// components/agent/dashboard/SubscriptionPlanCard.tsx
// R7 拆分：单个订阅计划卡片（展示 + 美元定价编辑）
// v2 合约无 updatePlan/deactivatePlan 能力，故不提供编辑/停用操作按钮；
// 但美元定价（081）存在网关 DB，作者可随时改，不影响链上 wei 价。
'use client'

import { useState, useEffect, useCallback } from 'react'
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
import { gatewayFetch, gatewayFetchAuthed } from '@/lib/gateway'

/** 081：GET /api/v1/agents/:chain/:agentId/plans/:planId/price 的返回体。 */
interface UsdPriceInfo {
  priceUsdCents: number | null
  effectiveUsdCents: number | null
  source: 'usd' | 'derived'
  maxUsdCents: number
}

interface SubscriptionPlanCardProps {
  plan: SubscriptionPlan
  /** 计价币解析必须带链：同一地址在不同链可能是不同代币，符号/精度不可跨链复用 */
  chain: SubscriptionChain
  /** 计划所属 Agent（美元定价接口的路径参数） */
  agentId: number
  /**
   * 取网关 JWT（PUT / DELETE 需要作者签名登录）。
   * 返回 null = 当前无法登录；不传 = 只读展示，不渲染改价入口。
   */
  getToken?: () => Promise<string | null>
}

/** 美分 → 美元输入值（保留两位小数）。 */
function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2)
}

export function SubscriptionPlanCard({ plan, chain, agentId, getToken }: SubscriptionPlanCardProps) {
  const { t } = useTranslation()
  const planDeactivated = isPlanDeactivated(plan)
  // v2 链上计划用 payToken（原生币=ZERO_ADDRESS）；v1 计划回退到 token 字段。
  const payToken = plan.payToken ?? plan.token ?? ZERO_ADDRESS

  const pricePath = `/api/v1/agents/${chain}/${agentId}/plans/${plan.planId}/price`

  const [priceInfo, setPriceInfo] = useState<UsdPriceInfo | null>(null)
  const [priceError, setPriceError] = useState(false)
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const loadPrice = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await gatewayFetch(pricePath, { signal })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as UsdPriceInfo
      if (signal?.aborted) return
      setPriceInfo(data)
      setPriceError(false)
    } catch {
      if (signal?.aborted) return
      setPriceError(true)
    }
  }, [pricePath])

  useEffect(() => {
    const ctrl = new AbortController()
    setEditing(false)
    setMessage(null)
    loadPrice(ctrl.signal)
    return () => ctrl.abort()
  }, [loadPrice])

  const startEdit = () => {
    const seed = priceInfo?.priceUsdCents ?? priceInfo?.effectiveUsdCents ?? null
    setInput(seed === null ? '' : centsToInput(seed))
    setMessage(null)
    setEditing(true)
  }

  /** 保存 / 撤销共用：取 token → 发请求 → 重新拉取权威价。 */
  const submit = async (method: 'PUT' | 'DELETE') => {
    if (!getToken) return

    let priceUsdCents = 0
    if (method === 'PUT') {
      const dollars = Number(input)
      const maxDollars = (priceInfo?.maxUsdCents ?? 10_000_000) / 100
      if (!Number.isFinite(dollars) || dollars < 0 || dollars > maxDollars) {
        setMessage({ kind: 'error', text: t('subscriptionPlanCard.invalidUsd') })
        return
      }
      priceUsdCents = Math.round(dollars * 100)
    }

    setSaving(true)
    setMessage(null)
    try {
      const token = await getToken()
      if (!token) {
        setMessage({ kind: 'error', text: t('subscriptionPlanCard.authRequired') })
        return
      }
      const res = await gatewayFetchAuthed(pricePath, {
        method,
        token,
        body: method === 'PUT' ? { priceUsdCents } : undefined,
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null) as { error?: string; message?: string } | null
        throw new Error(data?.message || data?.error || String(res.status))
      }
      await loadPrice()
      setEditing(false)
      setMessage({
        kind: 'ok',
        text: method === 'PUT' ? t('subscriptionPlanCard.usdSaved') : t('subscriptionPlanCard.usdCleared'),
      })
    } catch (err) {
      setMessage({
        kind: 'error',
        text: t('subscriptionPlanCard.usdSaveFailed', { message: err instanceof Error ? err.message : String(err) }),
      })
    } finally {
      setSaving(false)
    }
  }

  const effectiveCents = priceInfo?.effectiveUsdCents ?? null
  const sourceLabel = priceInfo?.source === 'usd'
    ? t('subscriptionPlanCard.usdSource')
    : t('subscriptionPlanCard.derivedSource')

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
          <span className="text-sm text-gray-600">{t('subscriptionPlanCard.usdPrice')}</span>
          {editing ? (
            <span className="text-sm text-gray-400">—</span>
          ) : (
            <span className="flex items-center gap-2 text-sm">
              {priceError ? (
                <span className="text-gray-400">{t('subscriptionPlanCard.usdUnavailable')}</span>
              ) : effectiveCents === null ? (
                <span className="text-gray-400">{t('subscriptionPlanCard.usdUnset')}</span>
              ) : (
                <>
                  <span className="font-semibold">${centsToInput(effectiveCents)}</span>
                  <span className="text-xs text-gray-500">{sourceLabel}</span>
                </>
              )}
              {getToken && !priceError && (
                <button
                  type="button"
                  onClick={startEdit}
                  className="text-xs text-blue-600 hover:text-blue-800"
                >
                  {t('subscriptionPlanCard.edit')}
                </button>
              )}
            </span>
          )}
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

      {editing && (
        <div className="mt-4 pt-4 border-t border-gray-200 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">$</span>
            <input
              type="text"
              inputMode="decimal"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="0.00"
              disabled={saving}
              className="w-28 px-2 py-1 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            <span className="text-xs text-gray-500">
              {t('subscriptionPlanCard.usdInputHint', { max: ((priceInfo?.maxUsdCents ?? 10_000_000) / 100).toLocaleString() })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => submit('PUT')}
              disabled={saving}
              className="px-3 py-1 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? t('subscriptionPlanCard.saving') : t('subscriptionPlanCard.save')}
            </button>
            {priceInfo?.priceUsdCents !== null && priceInfo?.priceUsdCents !== undefined && (
              <button
                type="button"
                onClick={() => submit('DELETE')}
                disabled={saving}
                className="px-3 py-1 text-xs font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 disabled:opacity-50"
              >
                {t('subscriptionPlanCard.clearUsd')}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setEditing(false); setMessage(null) }}
              disabled={saving}
              className="px-3 py-1 text-xs font-medium text-gray-500 hover:text-gray-700 disabled:opacity-50"
            >
              {t('subscriptionPlanCard.cancel')}
            </button>
          </div>
        </div>
      )}

      {message && (
        <p className={`mt-3 text-xs ${message.kind === 'ok' ? 'text-green-600' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
