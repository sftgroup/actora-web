// ---------------------------------------------------------------------------
// Actora — useTenantPlanPurchase Hook (R19.3 / D11)
// ---------------------------------------------------------------------------
// B-end / C-end purchase of a platform subscription tier through the unified
// payments endpoint, two rails:
//   x402 — fund the exact amount to the x402 pay-to wallet, then
//          POST /api/v1/payments { purpose:'tenant-plan', method:'x402', txHash }
//          → the Gateway verifies the tx then binds plan_id / quota_daily.
//   fiat — POST /api/v1/payments { purpose:'tenant-plan', method:'fiat' }
//          → Stripe Checkout Session; we redirect and the webhook binds the plan.
//          Only the platform's own plans (tenant-plan) use this rail — agent
//          subscriptions pay on the publisher's own checkout page.
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import type { Address, WalletClient } from 'viem'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'

export interface TenantPlanOption {
  id: string
  name: string
  slug: string
  price_monthly: string
  currency: string
  quota_daily: number
  quota_monthly: number
  /** T6：托管（在架中心化 Agent）数量上限 */
  max_agents: number
  byok_enabled: boolean
  rate_limit_rpm: number
  max_concurrent: number
  platform_models: { provider: string; model: string }[]
  /** 链上支付金额；未配置 FIAT_TOKEN_USD_PRICE 时为 null（T9-4 定价守卫）。 */
  price_wei: string | null
}

/** T9-2 链下开通申请单。 */
export interface TenantPlanRequest {
  id: string
  plan_id: string
  plan_slug: string
  plan_name: string
  price_monthly: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  decision_note: string | null
  created_at: string
}

interface X402Info {
  enabled: boolean
  priceWei?: string
  payTo?: string
  /** OE-5: escrow 金库地址（配置时存在）。支付应调 escrow.deposit()。 */
  escrowAddress?: string
  /** x402 实际所在链（网关 resolveChain 结果：sepolia | bsc | ethereum | base）。 */
  chain?: string
}

// InfraXEscrow.deposit()（payable，无参，emit Deposited 事件）— 金库支付调用。
const ESCROW_DEPOSIT_ABI = [
  {
    name: 'deposit',
    type: 'function',
    stateMutability: 'payable',
    inputs: [],
    outputs: [],
  },
] as const

export function useTenantPlanPurchase(opts: { accessToken: string | null; walletClient?: WalletClient }) {
  const { accessToken, walletClient } = opts
  const [plans, setPlans] = useState<TenantPlanOption[]>([])
  /** 全部在售档位（含无法在线支付、只能线下申请的）。 */
  const [allPlans, setAllPlans] = useState<TenantPlanOption[]>([])
  /** T9-2：链下开通申请（含审批结果）。 */
  const [requests, setRequests] = useState<TenantPlanRequest[]>([])
  const [requesting, setRequesting] = useState(false)
  const [payTo, setPayTo] = useState<string>('')
  const [escrowAddress, setEscrowAddress] = useState<string>('')
  /** 平台 Stripe 已配置（`rails.fiat.enabled`）时展示银行卡入口。 */
  const [fiatEnabled, setFiatEnabled] = useState(false)
  // x402 实际所在链（来自 /api/v1/payments/info 的 x402.chain），默认兜底 bsc。
  const [x402Chain, setX402Chain] = useState<string>('bsc')
  const [purchasing, setPurchasing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadPlans = useCallback(async () => {
    if (!accessToken) return
    try {
      const [plansRes, infoRes, requestsRes] = await Promise.all([
        gatewayFetchAuthed('/api/v1/tenant/plans', { token: accessToken }),
        fetch(`${GATEWAY_URL}/api/v1/payments/info`),
        gatewayFetchAuthed('/api/v1/tenant/plan-requests', { token: accessToken }),
      ])
      const plansData = await plansRes.json() as { plans?: TenantPlanOption[] }
      const infoData = await infoRes.json() as { x402?: X402Info; rails?: { fiat?: { enabled?: boolean } } }
      const requestsData = await requestsRes.json() as { requests?: TenantPlanRequest[] }
      const loaded = plansData.plans ?? []
      setAllPlans(loaded)
      // 链上轨需要可换算的 price_wei；法币轨只要有价格即可。
      setPlans(loaded.filter((p) => p.price_wei && p.price_wei !== '0'))
      setRequests(requestsData.requests ?? [])
      setFiatEnabled(Boolean(infoData.rails?.fiat?.enabled))
      setPayTo(infoData.x402?.payTo ?? '')
      setEscrowAddress(infoData.x402?.escrowAddress ?? '')
      setX402Chain(infoData.x402?.chain || 'bsc')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans')
    }
  }, [accessToken])

  useEffect(() => { loadPlans() }, [loadPlans])

  /** x402 purchase: fund the exact amount → verify+bind via the unified endpoint. */
  const purchase = useCallback(async (plan: TenantPlanOption, subscriber: Address) => {
    setPurchasing(true)
    setError(null)
    try {
      if (!walletClient) throw new Error('Wallet not connected')
      if (!payTo) throw new Error('x402 is not enabled on the Gateway (X402_PAY_TO missing)')
      if (!plan.price_wei) throw new Error('On-chain pricing is not configured for this plan (FIAT_TOKEN_USD_PRICE)')
      // 支付路径：escrow 金库已配置 → 调 escrow.deposit()（emit Deposited 事件，
      // verify 走金库判定入账）；否则原生币直转 payTo（EOA）。
      const hash = escrowAddress
        ? await walletClient.writeContract({
            address: escrowAddress as Address,
            abi: ESCROW_DEPOSIT_ABI,
            functionName: 'deposit',
            value: BigInt(plan.price_wei),
            chain: undefined,
            account: walletClient.account!,
          })
        : await walletClient.sendTransaction({
            to: payTo as Address,
            value: BigInt(plan.price_wei),
            chain: undefined,
            account: walletClient.account!,
          })
      const res = await gatewayFetchAuthed('/api/v1/payments', {
        method: 'POST',
        body: {
          method: 'x402',
          purpose: 'tenant-plan',
          tenantPlanId: plan.id,
          subscriber,
          txHash: hash,
          chain: x402Chain,
        },
      })
      const data = await res.json() as { error?: string; planSlug?: string }
      if (!res.ok) throw new Error(data.error || 'Purchase failed')
      await loadPlans()
      return { ok: true as const, planSlug: data.planSlug ?? '' }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purchase failed')
      return { ok: false as const, error: err instanceof Error ? err.message : 'Purchase failed' }
    } finally {
      setPurchasing(false)
    }
  }, [walletClient, payTo, escrowAddress, x402Chain, loadPlans])

  /**
   * Fiat purchase: create a Stripe Checkout Session for the plan, then hand the
   * browser over to Stripe. The plan is bound by the gateway webhook on
   * `checkout.session.completed`, so there is nothing to wait for here.
   * `successUrl` is required by Stripe (hosted checkout) and brings the user back.
   */
  const purchaseFiat = useCallback(async (plan: TenantPlanOption, subscriber: Address) => {
    setPurchasing(true)
    setError(null)
    try {
      const back = typeof window !== 'undefined' ? window.location.href : undefined
      const res = await gatewayFetchAuthed('/api/v1/payments', {
        method: 'POST',
        body: {
          method: 'fiat',
          purpose: 'tenant-plan',
          tenantPlanId: plan.id,
          subscriber,
          successUrl: back,
          cancelUrl: back,
        },
      })
      const data = await res.json() as { error?: string; sessionUrl?: string }
      if (!res.ok) throw new Error(data.error || 'Purchase failed')
      if (!data.sessionUrl) throw new Error('Stripe checkout session missing')
      window.location.assign(data.sessionUrl)
      return { ok: true as const }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purchase failed')
      return { ok: false as const, error: err instanceof Error ? err.message : 'Purchase failed' }
    } finally {
      setPurchasing(false)
    }
  }, [])

  /**
   * T9-2：链下开通申请。在线轨（x402 / 银行卡）不可用时，B 端提交申请单，
   * 由平台线下收款后审批；审批通过即落套餐并同步限额。
   */
  const requestPlan = useCallback(async (plan: TenantPlanOption, contact?: string, note?: string) => {
    setRequesting(true)
    setError(null)
    try {
      const res = await gatewayFetchAuthed('/api/v1/tenant/plan-requests', {
        method: 'POST',
        body: { plan_id: plan.id, contact, note },
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) throw new Error(data.error || 'Plan request failed')
      await loadPlans()
      return { ok: true as const }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plan request failed')
      return { ok: false as const, error: err instanceof Error ? err.message : 'Plan request failed' }
    } finally {
      setRequesting(false)
    }
  }, [loadPlans])

  return {
    plans,
    allPlans,
    requests,
    pendingRequest: requests.find((r) => r.status === 'pending') ?? null,
    payTo,
    fiatEnabled,
    purchasing,
    requesting,
    error,
    purchase,
    purchaseFiat,
    requestPlan,
  }
}
