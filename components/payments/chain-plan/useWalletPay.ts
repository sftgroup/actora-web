// components/payments/chain-plan/useWalletPay.ts — 连钱包直付（下单 → 切链 → 转账 → 核销）
'use client'

import { useTranslation } from 'react-i18next'
import { erc20Abi, type Address, type Hex } from 'viem'
import { getPublicClient } from 'wagmi/actions'
import { config as wagmiConfig } from '@/lib/wagmi/config'
import { CHAIN_ID_BY_CHAIN } from '@/lib/chains'
import type { ChainWriteParams } from '@/hooks/useChainWrite'
import type { ChainPlanAdapter, ChainPlanOrder, PayStage, SettlementChainKey } from './types'

export function useWalletPay({
  adapter,
  chain,
  symbol,
  order,
  isConnected,
  address,
  write,
  setError,
  setClaimUrl,
  setStage,
  setOrder,
  setPaidTx,
  confirmWithRetry,
}: {
  adapter: ChainPlanAdapter
  chain: SettlementChainKey
  symbol: string
  order: ChainPlanOrder | null
  isConnected: boolean
  address?: Address
  write: (params: ChainWriteParams) => Promise<Hex>
  setError: (error: string | null) => void
  setClaimUrl: (url: string | null) => void
  setStage: (stage: PayStage) => void
  setOrder: (order: ChainPlanOrder | null) => void
  setPaidTx: (hash: string | null) => void
  confirmWithRetry: (intentId: string, hash: string) => Promise<void>
}): { payWithWallet: () => Promise<void> } {
  const { t } = useTranslation()
  /** 钱包直付：下单 → 切链 → 钱包弹框转账 → 等上链 → 自动核销。 */
  const payWithWallet = async () => {
    if (!isConnected || !address) return
    const targetChainId = CHAIN_ID_BY_CHAIN[chain]
    setError(null)
    setClaimUrl(null)
    try {
      // 有效期内复用未支付订单，避免重复下单（与后端 60 分钟订单 TTL 对齐）
      let current = order && new Date(order.expiresAt).getTime() > Date.now() ? order : null
      if (!current) {
        setStage('creating')
        current = await adapter.create({ chain, symbol })
        setOrder(current)
        setPaidTx(null)
      }

      setStage('signing')
      // 写前切链由 useChainWrite 统一处理：钱包不在目标链时会先发起一次切换，
      // 用户拒绝则直接报错，不会把转账发到错链。
      const hash = await write({
        chain,
        address: current.asset.address as Address,
        abi: erc20Abi,
        functionName: 'transfer',
        args: [current.payTo as Address, BigInt(current.asset.amount)],
      })
      setPaidTx(hash)

      setStage('confirming')
      try {
        const publicClient = await getPublicClient(wagmiConfig, { chainId: targetChainId })
        await publicClient?.waitForTransactionReceipt({ hash, timeout: 90_000 })
      } catch {
        /* 前端等不到回执也继续核销：网关自己读 RPC，且核销幂等 */
      }
      await confirmWithRetry(current.intentId, hash)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('mcpPay.error'))
    } finally {
      setStage('idle')
    }
  }

  return { payWithWallet }
}
