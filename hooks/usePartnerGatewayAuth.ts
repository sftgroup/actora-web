// ---------------------------------------------------------------------------
// Actora — usePartnerGatewayAuth（兼容封装）
// ---------------------------------------------------------------------------
// B 端（intent='partner'）与 C 端共用 AuthProvider 的登录态与并发合并；
// 本 Hook 只保留旧的对外形状（含首次登录返回的 apiKey）。新代码请直接用 useAuth。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect } from 'react'
import { useAccount } from 'wagmi'
import { useAuth, type AuthContextData } from '@/hooks/useAuth'

interface PartnerContext extends AuthContextData {
  accessToken: string
  /** 仅本次登录新签发时非空（展示一次） */
  apiKey: string | null
  isNew: boolean
}

export function usePartnerGatewayAuth(opts?: { intent?: 'partner' | 'user' }) {
  const intent = opts?.intent ?? 'partner'
  const { isConnected } = useAccount()
  const { status, token, error, context, apiKey, isNew, signIn, refreshContext } = useAuth()

  const authenticate = useCallback(
    (force = false) => signIn({ intent, force }),
    [intent, signIn],
  )

  useEffect(() => {
    void authenticate()
  }, [authenticate, isConnected])

  return {
    isConnected,
    isLoading: status === 'authenticating',
    error,
    context: context
      ? ({ ...context, accessToken: token ?? '', apiKey, isNew } as PartnerContext)
      : null,
    authenticate,
    refreshContext,
  }
}
