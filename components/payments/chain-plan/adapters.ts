// components/payments/chain-plan/adapters.ts — 下单 / 核销端点适配器
import { GATEWAY_URL } from '@/lib/gateway'
import type { ChainPlanAdapter, ChainPlanOrder } from './types'

/** 带上 HTTP 状态码的错误：422（交易还没被 RPC 看到）需要重试。 */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

/** 匿名支付：按邮箱创建/复用无钱包租户，核销后发一次性领取码。 */
export function emailPlanAdapter(email: string, planId: string): ChainPlanAdapter {
  return {
    async create({ chain, symbol }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/plan-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), planId, chain, symbol }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to create order')
      return data as ChainPlanOrder
    },
    async confirm({ intentId, chain, txHash }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/plan-orders/${intentId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txHash, chain }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to verify payment')
      return { claimUrl: typeof data.claimUrl === 'string' ? data.claimUrl : null }
    },
    async status({ intentId }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/plan-orders/${intentId}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to load order')
      return {
        status: String(data.status ?? ''),
        claimUrl: typeof data.claimUrl === 'string' ? data.claimUrl : null,
      }
    },
    async get({ intentId }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/plan-orders/${intentId}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to load order')
      return data as ChainPlanOrder
    },
  }
}

/** 登录态支付：订单直接落在当前租户，核销即绑定套餐（无领取码）。 */
export function accountPlanAdapter(accessToken: string, planId: string): ChainPlanAdapter {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` }
  return {
    async create({ chain, symbol }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/intents`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ purpose: 'plan', planId, chain, symbol }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to create order')
      return data as ChainPlanOrder
    },
    async confirm({ intentId, chain, txHash }) {
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments/intents/${intentId}/confirm`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ txHash, chain }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to verify payment')
      return { claimUrl: null }
    },
  }
}

/** 匿名买包：按邮箱创建/复用无钱包租户，核销后发一次性领取码。 */
export function emailPackAdapter(email: string, sku: string): ChainPlanAdapter {
  return recoverableAdapter({
    createUrl: `${GATEWAY_URL}/api/v1/payments/pack-orders`,
    createBody: { email: email.trim().toLowerCase(), sku },
    confirmUrl: (intentId) => `${GATEWAY_URL}/api/v1/payments/pack-orders/${intentId}/confirm`,
    statusUrl: (intentId) => `${GATEWAY_URL}/api/v1/payments/pack-orders/${intentId}`,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** 登录态买包：订单落在当前租户，核销后额度直接入账（无领取码）。 */
export function accountPackAdapter(accessToken: string, sku: string): ChainPlanAdapter {
  return recoverableAdapter({
    createUrl: `${GATEWAY_URL}/api/v1/payments/intents`,
    createBody: { purpose: 'pack', sku },
    confirmUrl: (intentId) => `${GATEWAY_URL}/api/v1/payments/intents/${intentId}/confirm`,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
  })
}

/** 买包与套餐的请求形状一致，抽一层避免重复。 */
export function recoverableAdapter(opts: {
  createUrl: string
  createBody: Record<string, unknown>
  confirmUrl: (intentId: string) => string
  /** 邮箱入口传入：轮询订单状态实现自动到账（登录态不传）。 */
  statusUrl?: (intentId: string) => string
  headers: Record<string, string>
}): ChainPlanAdapter {
  return {
    async create({ chain, symbol }) {
      const res = await fetch(opts.createUrl, {
        method: 'POST',
        headers: opts.headers,
        body: JSON.stringify({ ...opts.createBody, chain, symbol }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed to create order')
      return data as ChainPlanOrder
    },
    async confirm({ intentId, chain, txHash }) {
      const res = await fetch(opts.confirmUrl(intentId), {
        method: 'POST',
        headers: opts.headers,
        body: JSON.stringify({ txHash, chain }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to verify payment')
      return { claimUrl: typeof data.claimUrl === 'string' ? data.claimUrl : null }
    },
    ...(opts.statusUrl
      ? {
          async status({ intentId }: { intentId: string }) {
            const res = await fetch(opts.statusUrl!(intentId))
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to load order')
            return {
              status: String(data.status ?? ''),
              claimUrl: typeof data.claimUrl === 'string' ? data.claimUrl : null,
            }
          },
          async get({ intentId }: { intentId: string }) {
            const res = await fetch(opts.statusUrl!(intentId))
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new HttpError(res.status, data.error || 'Failed to load order')
            return data as ChainPlanOrder
          },
        }
      : {}),
  }
}
