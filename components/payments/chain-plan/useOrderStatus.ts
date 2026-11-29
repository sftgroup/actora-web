// components/payments/chain-plan/useOrderStatus.ts — 倒计时与邮箱订单状态轮询
'use client'

import { useEffect, useRef, useState } from 'react'
import type { ChainPlanAdapter, ChainPlanOrder } from './types'

export function useOrderStatus({
  adapter,
  order,
  paid,
  depositFlow,
  onPaid,
  setClaimUrl,
  setPaid,
}: {
  adapter: ChainPlanAdapter
  order: ChainPlanOrder | null
  paid: boolean
  depositFlow: boolean
  onPaid?: () => void
  setClaimUrl: (url: string | null) => void
  setPaid: (paid: boolean) => void
}): { now: number; setNow: (now: number) => void } {
  const [now, setNow] = useState(() => Date.now())

  // adapter 可能是每次渲染新建的对象：轮询与回调走 ref，避免 effect 反复重启。
  const statusRef = useRef(adapter.status)
  const onPaidRef = useRef(onPaid)
  statusRef.current = adapter.status
  onPaidRef.current = onPaid

  /** 倒计时：邮箱订单展示地址剩余有效期（1h）。 */
  useEffect(() => {
    if (!order || paid || !depositFlow) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [order, paid, depositFlow])

  /** 自动到账：每 5s 轮询订单状态，核销后直接展示领取链接。 */
  useEffect(() => {
    if (!order || paid || !depositFlow) return
    const intentId = order.intentId
    let cancelled = false
    const poll = async () => {
      const status = statusRef.current
      if (!status) return
      try {
        const result = await status({ intentId })
        if (cancelled) return
        if (result.status === 'paid') {
          setClaimUrl(result.claimUrl)
          setPaid(true)
          onPaidRef.current?.()
        }
      } catch {
        /* 轮询失败静默，下一轮重试 */
      }
    }
    void poll()
    const timer = setInterval(() => { void poll() }, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [order, paid, depositFlow])

  return { now, setNow }
}
