// Shared helpers for admin tabs (split from app/admin/page.tsx, R7)
'use client'

import { GATEWAY_URL } from '@/lib/gateway'

export const GATEWAY = GATEWAY_URL

export const fmtWei = (w?: string | number | null) =>
  w === null || w === undefined ? '—' : Number(w) / 1e18 > 0 && Number(w) / 1e18 < 0.0001
    ? (Number(w) / 1e18).toExponential(2)
    : (Number(w) / 1e18).toLocaleString(undefined, { maximumFractionDigits: 4 })

export const fmtCents = (c?: string | number | null) =>
  c === null || c === undefined ? '—' : '$' + (Number(c) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })

/** 按币种精度格式化最小单位（原生币 18 位 / USDC 6 位）；精度未知时原样返回。 */
export const fmtUnits = (v?: string | number | null, decimals?: number | null) => {
  if (v === null || v === undefined) return '—'
  if (decimals === null || decimals === undefined) return String(v)
  const base = BigInt(10) ** BigInt(Math.max(0, decimals))
  const raw = BigInt(String(v))
  const whole = raw / base
  const frac = raw % base
  const fracStr = frac === BigInt(0)
    ? ''
    : '.' + frac.toString().padStart(decimals, '0').slice(0, 4).replace(/0+$/, '')
  return `${whole.toLocaleString()}${fracStr}`
}

/** ERC-20 地址缩略；原生币返回 'native' 标签。 */
export const shortToken = (token?: string | null) =>
  token ? `${token.slice(0, 6)}…${token.slice(-4)}` : 'native'

export const StatusDot = ({ ok }: { ok: boolean }) => <span className={`w-2 h-2 rounded-full inline-block ${ok ? 'bg-green-400' : 'bg-red-400'}`} />
