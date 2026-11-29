// components/payments/chain-plan/usePlanOrder.ts — 订单状态、下单、复制与核销
'use client'

import { useCallback, useMemo, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { formatUnits } from 'viem'
import { HttpError } from './adapters'
import type { ChainAsset, ChainPlanAdapter, ChainPlanOrder, PayStage, SettlementChainKey } from './types'

export interface PlanOrderArgs {
  adapter: ChainPlanAdapter
  chain: SettlementChainKey
  symbol: string
  assets: ChainAsset[]
  /** 商品美元价，仅用于下单前的按钮金额预估。 */
  priceUsd?: number
  onPaid?: () => void
  orderRef: MutableRefObject<ChainPlanOrder | null>
  resetOrderRef: MutableRefObject<() => void>
  setErrorRef: MutableRefObject<(error: string | null) => void>
  setNowRef: MutableRefObject<(now: number) => void>
}

export interface PlanOrderApi {
  order: ChainPlanOrder | null
  setOrder: (order: ChainPlanOrder | null) => void
  txHash: string
  setTxHash: (hash: string) => void
  paidTx: string | null
  setPaidTx: (hash: string | null) => void
  claimUrl: string | null
  setClaimUrl: (url: string | null) => void
  paid: boolean
  setPaid: (paid: boolean) => void
  stage: PayStage
  setStage: (stage: PayStage) => void
  error: string | null
  setError: (error: string | null) => void
  copied: 'payTo' | 'amount' | null
  amountDisplay: string
  estimateDisplay: string
  resetOrder: () => void
  copy: (key: 'payTo' | 'amount', value: string) => Promise<void>
  confirmWithRetry: (intentId: string, hash: string) => Promise<void>
  createOrder: () => Promise<void>
  confirmManual: () => Promise<void>
  payLabel: string
}

export function usePlanOrder({
  adapter,
  chain,
  symbol,
  assets,
  priceUsd,
  onPaid,
  orderRef,
  resetOrderRef,
  setErrorRef,
  setNowRef,
}: PlanOrderArgs): PlanOrderApi {
  const { t } = useTranslation()

  const [order, setOrder] = useState<ChainPlanOrder | null>(null)
  const [txHash, setTxHash] = useState('')
  const [paidTx, setPaidTx] = useState<string | null>(null)
  const [claimUrl, setClaimUrl] = useState<string | null>(null)
  const [paid, setPaid] = useState(false)
  const [stage, setStage] = useState<PayStage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<'payTo' | 'amount' | null>(null)

  // adapter 可能是每次渲染新建的对象：回调走 ref，避免 effect 反复重启。
  orderRef.current = order
  setErrorRef.current = setError

  /** 作废当前订单（换链 / 换商品时）。 */
  const resetOrder = useCallback(() => {
    setOrder(null)
    setPaidTx(null)
    setClaimUrl(null)
    setPaid(false)
  }, [])
  resetOrderRef.current = resetOrder

  const amountDisplay = useMemo(() => {
    if (!order) return ''
    try {
      return `${formatUnits(BigInt(order.asset.amount), order.asset.decimals)} ${order.asset.symbol}`
    } catch {
      return order.asset.amount
    }
  }, [order])

  /** 下单前按钮上的预估金额（与服务端口径一致：美元分 → 代币最小单位）。 */
  const estimateDisplay = useMemo(() => {
    const asset = assets.find((a) => a.symbol === symbol)
    if (!asset || priceUsd === undefined || !Number.isFinite(priceUsd) || priceUsd <= 0 || asset.decimals < 2) return ''
    try {
      const units = BigInt(Math.ceil(priceUsd * 100)) * BigInt(10) ** BigInt(asset.decimals - 2)
      return `${formatUnits(units, asset.decimals)} ${asset.symbol}`
    } catch {
      return ''
    }
  }, [assets, symbol, priceUsd])

  const copy = async (key: 'payTo' | 'amount', value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      /* 浏览器拒绝剪贴板时静默 */
    }
  }

  /** 核销：交易刚广播时 RPC 可能还读不到（422），按 3s 间隔重试到 90s。 */
  const confirmWithRetry = async (intentId: string, hash: string) => {
    const deadline = Date.now() + 90_000
    let message = t('mcpPay.error')
    while (Date.now() < deadline) {
      try {
        const { claimUrl: url } = await adapter.confirm({ intentId, chain, txHash: hash })
        setClaimUrl(url)
        setPaid(true)
        onPaid?.()
        return
      } catch (err) {
        message = err instanceof Error ? err.message : message
        if (!(err instanceof HttpError) || err.status !== 422) throw err
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }
    }
    throw new Error(message)
  }

  /** 外部模式：先生成订单，拿到地址 / 金额 / 二维码。 */
  const createOrder = async () => {
    setStage('creating')
    setError(null)
    setClaimUrl(null)
    try {
      const created = await adapter.create({ chain, symbol })
      setOrder(created)
      setPaidTx(null)
      setTxHash('')
      setNowRef.current(Date.now())
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mcpPay.error'))
    } finally {
      setStage('idle')
    }
  }

  /** 外部模式：转账后粘贴 txHash 核销。 */
  const confirmManual = async () => {
    if (!order) return
    setStage('confirming')
    setError(null)
    try {
      await confirmWithRetry(order.intentId, txHash.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mcpPay.error'))
    } finally {
      setStage('idle')
    }
  }

  const payLabel = stage === 'creating'
    ? t('mcpPay.creatingOrder')
    : stage === 'signing'
      ? t('mcpPay.waitingWallet')
      : stage === 'confirming'
        ? t('mcpPay.confirming')
        : t('mcpPay.payWithWallet', { amount: estimateDisplay || symbol || '' })

  return {
    order, setOrder,
    txHash, setTxHash,
    paidTx, setPaidTx,
    claimUrl, setClaimUrl,
    paid, setPaid,
    stage, setStage,
    error, setError,
    copied,
    amountDisplay, estimateDisplay,
    resetOrder,
    copy, confirmWithRetry, createOrder, confirmManual, payLabel,
  }
}
