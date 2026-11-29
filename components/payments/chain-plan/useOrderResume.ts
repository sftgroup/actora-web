// components/payments/chain-plan/useOrderResume.ts — 邮箱订单本地恢复与持久化
'use client'

import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { forgetOrder, readSavedOrder, rememberOrder } from './storage'
import type { ChainPlanAdapter, ChainPlanOrder, SettlementChainKey } from './types'

export function useOrderResume({
  adapter,
  itemKey,
  depositFlow,
  order,
  orderRef,
  setChain,
  setSymbol,
  setOrder,
  setNow,
  setClaimUrl,
  setPaid,
  onPaid,
  resetOrder,
}: {
  adapter: ChainPlanAdapter
  itemKey: string
  depositFlow: boolean
  order: ChainPlanOrder | null
  orderRef: MutableRefObject<ChainPlanOrder | null>
  setChain: (chain: SettlementChainKey) => void
  setSymbol: (symbol: string) => void
  setOrder: (order: ChainPlanOrder | null) => void
  setNow: (now: number) => void
  setClaimUrl: (url: string | null) => void
  setPaid: (paid: boolean) => void
  onPaid?: () => void
  resetOrder: () => void
}): { resuming: boolean } {
  /** 正在按本地记录恢复邮箱订单（刷新 / 关页后回来）。 */
  const [resuming, setResuming] = useState(false)

  // adapter 可能是每次渲染新建的对象：恢复与回调走 ref，避免 effect 反复重启。
  const getRef = useRef(adapter.get)
  const onPaidRef = useRef(onPaid)
  getRef.current = adapter.get
  onPaidRef.current = onPaid

  /** 邮箱订单恢复：刷新 / 关页后按本地 intentId 取回地址、金额与有效期。 */
  useEffect(() => {
    if (!depositFlow || orderRef.current) return
    const load = getRef.current
    if (!load) return
    const saved = readSavedOrder(itemKey)
    if (!saved) return
    let cancelled = false
    setResuming(true)
    void (async () => {
      try {
        const restored = await load({ intentId: saved.intentId })
        if (cancelled) return
        setChain(restored.chain)
        setSymbol(restored.asset.symbol)
        setOrder(restored)
        setNow(Date.now())
        // 恢复时订单可能已经到账：直接展示领取链接，不必再等下一轮轮询。
        const snapshot = restored as ChainPlanOrder & { status?: string; claimUrl?: string | null }
        if (snapshot.status === 'paid') {
          setClaimUrl(typeof snapshot.claimUrl === 'string' ? snapshot.claimUrl : null)
          setPaid(true)
          onPaidRef.current?.()
        }
      } catch {
        // 订单不存在 / 已被清理：丢掉本地记录，回到「新建订单」。
        if (!cancelled) forgetOrder(itemKey)
      } finally {
        if (!cancelled) setResuming(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [itemKey, depositFlow])

  /**
   * 邮箱订单落本地：刷新 / 关页后可恢复。
   * 已付款也保留（24h 内），让用户能回到领取链接，避免刷新后丢失 API Key 入口。
   */
  useEffect(() => {
    if (!order || !depositFlow) return
    rememberOrder(itemKey, order)
  }, [itemKey, depositFlow, order])

  // 换商品 → 旧订单作废
  useEffect(() => {
    resetOrder()
  }, [itemKey])

  return { resuming }
}
