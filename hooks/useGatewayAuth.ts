// ---------------------------------------------------------------------------
// Actora — useGatewayAuth（兼容封装）
// ---------------------------------------------------------------------------
// 登录实现已收敛到 AuthProvider（见 hooks/useAuth.ts、components/providers/
// AuthProvider.tsx）。本 Hook 只保留旧的对外形状，避免调用点大改；新代码请直接
// 使用 useAuth。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect } from 'react'
import { useAccount } from 'wagmi'
import { useAuth, type AuthContextData } from '@/hooks/useAuth'

interface GatewayContext extends AuthContextData {
  accessToken: string
}

/**
 * @param _gatewayUrl 兼容旧签名（实际请求地址统一由 lib/gateway 的 GATEWAY_URL 决定）
 * @param opts.lazy    true → 不自动登录，由调用方显式 `authenticate()`
 */
export function useGatewayAuth(
  _gatewayUrl?: string,
  opts?: { lazy?: boolean },
) {
  const { address, isConnected } = useAccount()
  const { status, token, error, context, signIn, refreshContext } = useAuth()

  const authenticate = useCallback(
    (force = false) => signIn({ intent: 'user', force }),
    [signIn],
  )

  useEffect(() => {
    if (!opts?.lazy) void authenticate()
  }, [authenticate, opts?.lazy, address, isConnected])

  return {
    accessToken: token,
    isLoading: status === 'authenticating',
    error,
    isAuthenticated: status === 'authenticated',
    context: context ? ({ ...context, accessToken: token ?? '' } as GatewayContext) : null,
    authenticate,
    refreshContext,
  }
}
