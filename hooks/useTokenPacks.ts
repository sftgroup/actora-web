// ---------------------------------------------------------------------------
// Actora — useTokenPacks Hook (ACTORA_CHARGING_PLAN §7.1)
// ---------------------------------------------------------------------------
// 超额 token 包：套餐配额耗尽后的弹性用量（扣费顺序 套餐配额 → token 包 → 429）。
//   1. GET /api/v1/billing/token-packs → { catalog(含 priceWei), balance, packs }
//   2. fund the exact amount to the x402 pay-to wallet (walletClient transfer /
//      escrow.deposit) — same zero-touch path as tenant-plan purchases
//   3. POST /api/v1/payments { purpose:'token-pack', method:'x402', packId, txHash }
//      → the Gateway verifies the tx then activates a 30-day rolling pack
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import type { Address, WalletClient } from 'viem'
import { GATEWAY_URL } from '@/lib/gateway'

export interface TokenPackSpec {
  id: string
  label: string
  tokens: number
  priceUsd: number
  priceWei: string
}

export interface TokenPackRow {
  id: string
  tokens: number
  usedTokens: number
  remaining: number
  status: string
  expiresAt: string
  createdAt: string
}

interface TokenPacksResponse {
  catalog?: TokenPackSpec[]
  balance?: number
  packs?: TokenPackRow[]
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

export function useTokenPacks(opts: { accessToken: string | null; walletClient?: WalletClient }) {
  const { accessToken, walletClient } = opts
  const [catalog, setCatalog] = useState<TokenPackSpec[]>([])
  const [balance, setBalance] = useState(0)
  const [packs, setPacks] = useState<TokenPackRow[]>([])
  const [payTo, setPayTo] = useState<string>('')
  const [escrowAddress, setEscrowAddress] = useState<string>('')
  // x402 实际所在链（来自 /api/v1/payments/info 的 x402.chain），默认兜底 oxachain。
  const [x402Chain, setX402Chain] = useState<string>('oxachain')
  const [purchasing, setPurchasing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!accessToken) return
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` }
      const [packsRes, infoRes] = await Promise.all([
        fetch(`${GATEWAY_URL}/api/v1/billing/token-packs`, { headers }),
        fetch(`${GATEWAY_URL}/api/v1/payments/info`),
      ])
      const data = await packsRes.json() as TokenPacksResponse
      const infoData = await infoRes.json() as { x402?: { payTo?: string; escrowAddress?: string; chain?: string } }
      setCatalog(data.catalog ?? [])
      setBalance(data.balance ?? 0)
      setPacks(data.packs ?? [])
      setPayTo(infoData.x402?.payTo ?? '')
      setEscrowAddress(infoData.x402?.escrowAddress ?? '')
      setX402Chain(infoData.x402?.chain || 'oxachain')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load token packs')
    }
  }, [accessToken])

  useEffect(() => { load() }, [load])

  /** x402 purchase: fund the exact amount → verify+activate via the unified endpoint. */
  const purchase = useCallback(async (pack: TokenPackSpec, subscriber: Address) => {
    setPurchasing(true)
    setError(null)
    try {
      if (!walletClient) throw new Error('Wallet not connected')
      if (!payTo) throw new Error('x402 is not enabled on the Gateway (X402_PAY_TO missing)')
      if (!pack.priceWei || pack.priceWei === '0') throw new Error('Pack pricing unavailable')
      // 支付路径：escrow 金库已配置 → 调 escrow.deposit()（emit Deposited 事件，
      // verify 走金库判定入账）；否则原生币直转 payTo（EOA）。
      const hash = escrowAddress
        ? await walletClient.writeContract({
            address: escrowAddress as Address,
            abi: ESCROW_DEPOSIT_ABI,
            functionName: 'deposit',
            value: BigInt(pack.priceWei),
            chain: undefined,
            account: walletClient.account!,
          })
        : await walletClient.sendTransaction({
            to: payTo as Address,
            value: BigInt(pack.priceWei),
            chain: undefined,
            account: walletClient.account!,
          })
      const res = await fetch(`${GATEWAY_URL}/api/v1/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'x402',
          purpose: 'token-pack',
          packId: pack.id,
          subscriber,
          txHash: hash,
          chain: x402Chain,
        }),
      })
      const data = await res.json() as { error?: string; packId?: string; tokens?: number }
      if (!res.ok) throw new Error(data.error || 'Purchase failed')
      await load()
      return { ok: true as const, packId: data.packId ?? '' }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purchase failed')
      return { ok: false as const, error: err instanceof Error ? err.message : 'Purchase failed' }
    } finally {
      setPurchasing(false)
    }
  }, [walletClient, payTo, escrowAddress, x402Chain, load])

  return { catalog, balance, packs, purchasing, error, purchase, reload: load }
}
