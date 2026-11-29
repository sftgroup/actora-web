// components/payments/chain-plan/usePlanAssets.ts — 链 / 资产 / 币种状态与换链拉取
'use client'

import { useEffect, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { GATEWAY_URL } from '@/lib/gateway'
import type { ChainAsset, ChainPlanOrder, SettlementChainKey } from './types'

export interface PlanAssetsApi {
  chain: SettlementChainKey
  setChain: (chain: SettlementChainKey) => void
  assets: ChainAsset[]
  symbol: string
  setSymbol: (symbol: string) => void
}

export function usePlanAssets({
  orderRef,
  resetOrder,
  setError,
}: {
  orderRef: MutableRefObject<ChainPlanOrder | null>
  resetOrder: () => void
  setError: (error: string | null) => void
}): PlanAssetsApi {
  const { t } = useTranslation()
  const [chain, setChain] = useState<SettlementChainKey>('bsc')
  const [assets, setAssets] = useState<ChainAsset[]>([])
  const [symbol, setSymbol] = useState('')

  // 换链 → 拉该链可买套餐的资产（roles 含 plan）
  useEffect(() => {
    let cancelled = false
    // 只有真正换链才作废旧订单：恢复订单时会先 setChain 对齐订单链，需保留订单。
    if (orderRef.current && orderRef.current.chain !== chain) {
      resetOrder()
    }
    setError(null)
    fetch(`${GATEWAY_URL}/api/v1/payments/assets?chain=${chain}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        const usable = ((data?.assets ?? []) as ChainAsset[]).filter((a) => a.roles?.includes('plan'))
        setAssets(usable)
        // 恢复订单时保持订单资产选中，避免下拉框跳回第一个。
        const current = orderRef.current?.chain === chain ? orderRef.current.asset.symbol : ''
        setSymbol(usable.some((a) => a.symbol === current) ? current : usable[0]?.symbol ?? '')
      })
      .catch(() => {
        if (!cancelled) setError(t('mcpPay.error'))
      })
    return () => {
      cancelled = true
    }
  }, [chain, t])

  return { chain, setChain, assets, symbol, setSymbol }
}
