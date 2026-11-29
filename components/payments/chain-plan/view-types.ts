// components/payments/chain-plan/view-types.ts — ChainPlanPay 视图层 props
import type { ChainAsset, ChainPlanAdapter, ChainPlanOrder, SettlementChainKey } from './types'

export interface ChainPlanPayViewProps {
  chain: SettlementChainKey
  setChain: (chain: SettlementChainKey) => void
  assets: ChainAsset[]
  symbol: string
  onAssetChange: (symbol: string) => void
  order: ChainPlanOrder | null
  isConnected: boolean
  qrValue: string
  paid: boolean
  payTo: string
  amountDisplay: string
  paidTx: string | null
  depositFlow: boolean
  remainingMs: number
  error: string | null
  copied: 'payTo' | 'amount' | null
  copy: (key: 'payTo' | 'amount', value: string) => void
  payWithWallet: () => void
  payLabel: string
  busy: boolean
  canPay: boolean
  resuming: boolean
  createOrder: () => void
  canCreate: boolean
  depositExpired: boolean
  txHash: string
  setTxHash: (hash: string) => void
  confirmManual: () => void
  canConfirm: boolean
  claimUrl: string | null
}

export interface ChainPlanPayProps {
  adapter: ChainPlanAdapter
  /** 商品标识（planId 或 sku）；变化时清空旧订单。 */
  itemKey: string
  /** 商品美元价，仅用于下单前的按钮金额预估。 */
  priceUsd?: number
  /** 未填邮箱 / 未选商品时禁用下单。 */
  canOrder?: boolean
  /** 核销成功回调（登录态用于刷新套餐上下文）。 */
  onPaid?: () => void
}
