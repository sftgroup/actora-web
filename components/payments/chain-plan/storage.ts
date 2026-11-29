// components/payments/chain-plan/storage.ts — 订单本地恢复（localStorage）
'use client'

import { PUBLIC_CHAINS } from '@/lib/chains'
import type { ChainPlanOrder, SettlementChainKey } from './types'

/** 恢复窗口：订单过期超过 24h 后不再恢复（与扫链宽限期一致）。 */
export const RESUME_TTL_MS = 24 * 60 * 60 * 1000

/** 本地保存的订单定位信息：地址、金额、有效期在恢复时从网关重新取。 */
export interface SavedOrderRef {
  intentId: string
  chain: SettlementChainKey
  symbol: string
  savedAt: number
}

/** 按商品隔离：换套餐 / 换 SKU 不会串单。 */
export function savedOrderKey(itemKey: string): string {
  return `actora:deposit-intent:${itemKey}`
}

export function readSavedOrder(itemKey: string): SavedOrderRef | null {
  if (typeof window === 'undefined' || !itemKey) return null
  try {
    const raw = window.localStorage.getItem(savedOrderKey(itemKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedOrderRef> | null
    if (!parsed?.intentId || !parsed.symbol) return null
    if (!PUBLIC_CHAINS.includes(parsed.chain as SettlementChainKey)) return null
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0
    // 超出恢复窗口：旧地址已不可用，直接丢弃。
    if (Date.now() - savedAt > RESUME_TTL_MS) {
      window.localStorage.removeItem(savedOrderKey(itemKey))
      return null
    }
    return { intentId: parsed.intentId, chain: parsed.chain as SettlementChainKey, symbol: parsed.symbol, savedAt }
  } catch {
    return null
  }
}

export function rememberOrder(itemKey: string, order: ChainPlanOrder): void {
  if (typeof window === 'undefined' || !itemKey || !order.intentId) return
  try {
    const key = savedOrderKey(itemKey)
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as Partial<SavedOrderRef> | null) : null
    // 同一订单不刷新 savedAt，避免恢复窗口被反复续期。
    if (parsed?.intentId === order.intentId) return
    const ref: SavedOrderRef = {
      intentId: order.intentId,
      chain: order.chain,
      symbol: order.asset.symbol,
      savedAt: Date.now(),
    }
    window.localStorage.setItem(key, JSON.stringify(ref))
  } catch {
    /* 隐私模式可能禁用 localStorage：静默降级为不恢复 */
  }
}

export function forgetOrder(itemKey: string): void {
  if (typeof window === 'undefined' || !itemKey) return
  try {
    window.localStorage.removeItem(savedOrderKey(itemKey))
  } catch {
    /* ignore */
  }
}
