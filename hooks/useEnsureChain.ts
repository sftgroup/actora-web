// ---------------------------------------------------------------------------
// Actora — useEnsureChain
// ---------------------------------------------------------------------------
// 全站唯一的主动切链入口。设计约束（见 docs/WALLET_AUTH_AND_CHAIN_DESIGN.md）：
//   - 钱包网络只决定「能不能签名」，连接钱包时不自动切链；
//   - 读操作一律用目标链的 publicClient，不要求切链；
//   - 写操作执行前必须保证 钱包网络 === 业务链，否则不发签名请求；
//   - 用户拒绝切链后**不重试**，由调用方展示错误。
// 返回值不抛异常，调用方按 reason 决定提示文案。
// ---------------------------------------------------------------------------
'use client'

import { useCallback } from 'react'
import { useConfig } from 'wagmi'
import { getAccount, getChainId, switchChain } from 'wagmi/actions'
import {
  CHAIN_ID_BY_CHAIN,
  PUBLIC_CHAINS,
  type SubscriptionChainKey,
} from '@/lib/contract-addresses'

export type ChainGuardFailure =
  | 'not_connected'
  | 'chain_disabled'
  | 'switch_rejected'
  | 'switch_failed'

export type EnsureChainResult =
  | { ok: true; chain: SubscriptionChainKey }
  | { ok: false; reason: ChainGuardFailure; message: string }

/** EIP-1193 用户拒绝（4001）及常见钱包文案。 */
export function isUserRejectedError(err: unknown): boolean {
  const e = err as {
    code?: number
    name?: string
    message?: string
    cause?: { code?: number; name?: string; message?: string }
  } | null
  if (!e) return false
  if (e.code === 4001 || e.cause?.code === 4001) return true
  if (e.name === 'UserRejectedRequestError' || e.cause?.name === 'UserRejectedRequestError') return true
  return /user rejected|user denied|rejected the request|denied transaction/i.test(
    `${e.message ?? ''} ${e.cause?.message ?? ''}`,
  )
}

export function useEnsureChain(): (chain: SubscriptionChainKey) => Promise<EnsureChainResult> {
  const config = useConfig()

  return useCallback(async (chain: SubscriptionChainKey): Promise<EnsureChainResult> => {
    const targetChainId = CHAIN_ID_BY_CHAIN[chain]
    if (!targetChainId || !PUBLIC_CHAINS.includes(chain)) {
      return { ok: false, reason: 'chain_disabled', message: 'CHAIN_DISABLED' }
    }

    // 用 wagmi 运行时状态而不是渲染期闭包，避免同一轮事件里二次校验读到旧链。
    const account = getAccount(config)
    if (!account.isConnected) {
      return { ok: false, reason: 'not_connected', message: 'WALLET_NOT_CONNECTED' }
    }
    if (getChainId(config) === targetChainId) {
      return { ok: true, chain }
    }

    try {
      await switchChain(config, { chainId: targetChainId })
      return { ok: true, chain }
    } catch (err) {
      if (isUserRejectedError(err)) {
        return { ok: false, reason: 'switch_rejected', message: 'CHAIN_SWITCH_REJECTED' }
      }
      return { ok: false, reason: 'switch_failed', message: 'CHAIN_SWITCH_FAILED' }
    }
  }, [config])
}
