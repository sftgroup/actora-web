// components/payments/chain-plan/ChainPlanPayView.tsx — ChainPlanPay 顶层编排与布局组合
'use client'

import { useRef } from 'react'
import { useAccount } from 'wagmi'
import { CHAIN_ID_BY_CHAIN } from '@/lib/chains'
import { useChainWrite } from '@/hooks/useChainWrite'
import { usePlanAssets } from './usePlanAssets'
import { usePlanOrder } from './usePlanOrder'
import { useOrderStatus } from './useOrderStatus'
import { useOrderResume } from './useOrderResume'
import { useWalletPay } from './useWalletPay'
import { PlanOrderPanel } from './PlanOrderPanel'
import { PaymentStatusPanel } from './PaymentStatusPanel'
import type { ChainPlanOrder } from './types'
import type { ChainPlanPayProps, ChainPlanPayViewProps } from './view-types'

export type { ChainPlanPayProps, ChainPlanPayViewProps } from './view-types'

export function ChainPlanPayView({
  chain,
  setChain,
  assets,
  symbol,
  onAssetChange,
  order,
  isConnected,
  qrValue,
  paid,
  payTo,
  amountDisplay,
  paidTx,
  depositFlow,
  remainingMs,
  error,
  copied,
  copy,
  payWithWallet,
  payLabel,
  busy,
  canPay,
  resuming,
  createOrder,
  canCreate,
  depositExpired,
  txHash,
  setTxHash,
  confirmManual,
  canConfirm,
  claimUrl,
}: ChainPlanPayViewProps) {
  return (
    <div className="space-y-4">
      <PlanOrderPanel
        chain={chain}
        setChain={setChain}
        assets={assets}
        symbol={symbol}
        onAssetChange={onAssetChange}
        order={order}
        isConnected={isConnected}
        qrValue={qrValue}
        paid={paid}
        payTo={payTo}
        amountDisplay={amountDisplay}
        paidTx={paidTx}
        depositFlow={depositFlow}
        remainingMs={remainingMs}
        copied={copied}
        copy={copy}
      />
      <PaymentStatusPanel
        order={order}
        isConnected={isConnected}
        paid={paid}
        depositFlow={depositFlow}
        error={error}
        busy={busy}
        canPay={canPay}
        resuming={resuming}
        createOrder={createOrder}
        canCreate={canCreate}
        depositExpired={depositExpired}
        payWithWallet={payWithWallet}
        payLabel={payLabel}
        txHash={txHash}
        setTxHash={setTxHash}
        confirmManual={confirmManual}
        canConfirm={canConfirm}
        claimUrl={claimUrl}
      />
    </div>
  )
}

export function ChainPlanPay({ adapter, itemKey, priceUsd, canOrder = true, onPaid }: ChainPlanPayProps) {
  const { write } = useChainWrite()
  const { address, isConnected } = useAccount()

  /** 邮箱订单：等扫链自动到账（不提供手动 txHash 作为主路径）。 */
  const depositFlow = !isConnected && typeof adapter.status === 'function'

  // 跨 hook 的共享引用：assets 先于订单 hook 调用，通过 ref 回填订单作废 / 错误 / 计时器。
  const orderRef = useRef<ChainPlanOrder | null>(null)
  const resetOrderRef = useRef<() => void>(() => {})
  const setErrorRef = useRef<(error: string | null) => void>(() => {})
  const setNowRef = useRef<(now: number) => void>(() => {})

  const assetsApi = usePlanAssets({
    orderRef,
    resetOrder: () => resetOrderRef.current(),
    setError: (error) => setErrorRef.current(error),
  })

  const orderApi = usePlanOrder({
    adapter, chain: assetsApi.chain, symbol: assetsApi.symbol, assets: assetsApi.assets,
    priceUsd, onPaid, orderRef, resetOrderRef, setErrorRef, setNowRef,
  })

  const statusApi = useOrderStatus({
    adapter, order: orderApi.order, paid: orderApi.paid, depositFlow, onPaid,
    setClaimUrl: orderApi.setClaimUrl, setPaid: orderApi.setPaid,
  })
  setNowRef.current = statusApi.setNow

  const { resuming } = useOrderResume({
    adapter, itemKey, depositFlow, order: orderApi.order, orderRef, onPaid,
    setChain: assetsApi.setChain, setSymbol: assetsApi.setSymbol, setOrder: orderApi.setOrder,
    setNow: statusApi.setNow, setClaimUrl: orderApi.setClaimUrl, setPaid: orderApi.setPaid,
    resetOrder: orderApi.resetOrder,
  })

  const { payWithWallet } = useWalletPay({
    adapter, chain: assetsApi.chain, symbol: assetsApi.symbol, order: orderApi.order,
    isConnected, address, write, setError: orderApi.setError, setClaimUrl: orderApi.setClaimUrl,
    setStage: orderApi.setStage, setOrder: orderApi.setOrder, setPaidTx: orderApi.setPaidTx,
    confirmWithRetry: orderApi.confirmWithRetry,
  })

  const payTo = orderApi.order?.depositAddress || orderApi.order?.payTo || ''
  const remainingMs = orderApi.order ? Math.max(0, Date.parse(orderApi.order.expiresAt) - statusApi.now) : 0
  const depositExpired = depositFlow && !!orderApi.order && !orderApi.paid && remainingMs <= 0

  /** 二维码：EIP-681 ERC-20 transfer，金额已内嵌。 */
  const qrValue = orderApi.order
    ? `ethereum:${orderApi.order.asset.address}@${CHAIN_ID_BY_CHAIN[assetsApi.chain]}/transfer?address=${payTo}&uint256=${orderApi.order.asset.amount}`
    : ''

  const busy = orderApi.stage !== 'idle'
  const canPay = !busy && isConnected && canOrder && !!itemKey && !!assetsApi.symbol
  const canCreate = !busy && canOrder && !!itemKey && !!assetsApi.symbol
  const canConfirm = !busy && !!orderApi.order && /^0x[0-9a-fA-F]{64}$/.test(orderApi.txHash.trim())

  const onAssetChange = (value: string) => {
    assetsApi.setSymbol(value)
    orderApi.setOrder(null)
    orderApi.setPaidTx(null)
  }

  return (
    <ChainPlanPayView
      chain={assetsApi.chain} setChain={assetsApi.setChain}
      assets={assetsApi.assets} symbol={assetsApi.symbol} onAssetChange={onAssetChange}
      order={orderApi.order} isConnected={isConnected} qrValue={qrValue} paid={orderApi.paid}
      payTo={payTo} amountDisplay={orderApi.amountDisplay} paidTx={orderApi.paidTx}
      depositFlow={depositFlow} remainingMs={remainingMs} error={orderApi.error}
      copied={orderApi.copied} copy={orderApi.copy} payWithWallet={payWithWallet}
      payLabel={orderApi.payLabel} busy={busy} canPay={canPay} resuming={resuming}
      createOrder={orderApi.createOrder} canCreate={canCreate} depositExpired={depositExpired}
      txHash={orderApi.txHash} setTxHash={orderApi.setTxHash}
      confirmManual={orderApi.confirmManual} canConfirm={canConfirm} claimUrl={orderApi.claimUrl}
    />
  )
}
