// ---------------------------------------------------------------------------
// Actora — useX402Payee（P4 收款地址登记）
// ---------------------------------------------------------------------------
//   GET    /api/v1/tenant/x402/payee   当前收款地址与 listing 状态
//   POST   /api/v1/tenant/x402/payee   登记收款地址（免签名）
//   DELETE /api/v1/tenant/x402/payee   撤回（该 agent 的 x402 停用）
//
// 登记无需钱包签名：地址只用于收款，Keel 侧免签名直登即可 approved。
// 未登记时 x402 不可用（平台不代收）。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import { gatewayFetchAuthed } from '@/lib/gateway'

export interface X402Payee {
  payTo: string | null
  verified: boolean
  listingId: string | null
  listingStatus: string | null
  serviceName: string | null
}

export interface X402PayeeState {
  payee: X402Payee
  ready: boolean
  network: string
  asset: string
  platform: { basePayTo: string; solanaPayTo: string | null }
}

export class X402PayeeError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message?: string,
  ) {
    super(message || code)
    this.name = 'X402PayeeError'
  }
}

function errorFromBody(body: unknown, status: number): X402PayeeError {
  const b = (body ?? {}) as { error?: unknown; message?: unknown }
  // 429 的 error 文案是 "Rate limit exceeded" / "Too many concurrent requests"，
  // 不属于稳定错误码；统一归到 RATE_LIMITED，UI 才能给出可操作的提示。
  const code = status === 429
    ? 'RATE_LIMITED'
    : (typeof b.error === 'string' && b.error ? b.error : `HTTP_${status}`)
  return new X402PayeeError(code, status, typeof b.message === 'string' ? b.message : undefined)
}

// /user/billing 上 X402WalletCard 与 X402PayeeCard 会同时挂载并各拉一次同一接口；
// 免费套餐 maxConcurrent=1，第二个请求会被 429。这里按 token 合并同一时刻的 GET。
let inflightPayee: {
  token: string
  promise: Promise<{ ok: boolean; status: number; body: unknown }>
} | null = null

function fetchPayeeOnce(token: string) {
  if (inflightPayee?.token === token) return inflightPayee.promise
  const promise = (async () => {
    const res = await gatewayFetchAuthed('/api/v1/tenant/x402/payee', { token })
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) }
  })()
  inflightPayee = { token, promise }
  void promise.finally(() => {
    if (inflightPayee?.promise === promise) inflightPayee = null
  })
  return promise
}

interface UseX402PayeeReturn {
  data: X402PayeeState | null
  isLoading: boolean
  isBusy: boolean
  error: string | null
  errorMessage: string | null
  refetch: () => Promise<void>
  /** 登记收款地址（免签名）；成功后 gate 用该地址收款。 */
  register: (payTo: string) => Promise<void>
  /** 撤回收款地址；该 agent 的 x402 随之停用。 */
  clear: () => Promise<void>
}

export function useX402Payee(accessToken: string | null): UseX402PayeeReturn {
  const [data, setData] = useState<X402PayeeState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const fail = useCallback((err: unknown) => {
    if (err instanceof X402PayeeError) {
      setError(err.code)
      setErrorMessage(err.message !== err.code ? err.message : null)
    } else {
      setError('NETWORK')
      setErrorMessage(err instanceof Error ? err.message : null)
    }
  }, [])

  const refetch = useCallback(async () => {
    if (!accessToken) return
    setIsLoading(true)
    try {
      const { ok, status, body } = await fetchPayeeOnce(accessToken)
      if (!ok) throw errorFromBody(body, status)
      setData(body as X402PayeeState)
    } catch (err) {
      fail(err)
    } finally {
      setIsLoading(false)
    }
  }, [accessToken, fail])

  useEffect(() => {
    setError(null)
    setErrorMessage(null)
    void refetch()
  }, [refetch])

  const register = useCallback(
    async (payTo: string) => {
      setError(null)
      setErrorMessage(null)
      if (!accessToken) {
        fail(new X402PayeeError('UNAUTHORIZED', 401))
        return
      }
      setIsBusy(true)
      try {
        const res = await gatewayFetchAuthed('/api/v1/tenant/x402/payee', {
          method: 'POST',
          token: accessToken,
          body: { payTo },
        })
        const saved = await res.json().catch(() => ({}))
        if (!res.ok) throw errorFromBody(saved, res.status)
        setData(saved as X402PayeeState)
      } catch (err) {
        fail(err)
      } finally {
        setIsBusy(false)
      }
    },
    [accessToken, fail],
  )

  const clear = useCallback(async () => {
    setError(null)
    setErrorMessage(null)
    if (!accessToken) {
      fail(new X402PayeeError('UNAUTHORIZED', 401))
      return
    }
    setIsBusy(true)
    try {
      const res = await gatewayFetchAuthed('/api/v1/tenant/x402/payee', {
        method: 'DELETE',
        token: accessToken,
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw errorFromBody(body, res.status)
      setData(body as X402PayeeState)
    } catch (err) {
      fail(err)
    } finally {
      setIsBusy(false)
    }
  }, [accessToken, fail])

  return { data, isLoading, isBusy, error, errorMessage, refetch, register, clear }
}
