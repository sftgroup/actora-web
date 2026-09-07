// ---------------------------------------------------------------------------
// Actora — useGatewayAuth Hook
// ---------------------------------------------------------------------------
// EIP-191 wallet auth → Gateway JWT.
// 支持两类签名来源：
//   1) wagmi 钱包（EOA，MetaMask 等浏览器钱包）—— 原有路径
//   2) 外部签名器（PocketX MPC 邮箱钱包）—— 第三个参数 externalSigner 传入
// Auto-requests challenge, signs, fetches token, handles renewal.
// ---------------------------------------------------------------------------

'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useWalletClient, useAccount } from 'wagmi'
import { useOptionalPocketxWallet } from '@/hooks/usePocketxWallet'

// 认证 token 持久化（按地址区分）：刷新页面时复用，避免每次重新签名
const C_TOKEN_KEY = (addr: string) => `actora_gateway_token_c_${addr.toLowerCase()}`

function getStoredCToken(addr: string): string | null {
  try {
    return window.localStorage.getItem(C_TOKEN_KEY(addr))
  } catch {
    return null
  }
}

function storeCToken(addr: string, token: string) {
  try {
    window.localStorage.setItem(C_TOKEN_KEY(addr), token)
  } catch {
    /* ignore */
  }
}

/** 外部签名器契约（PocketX MPC 钱包等非 wagmi 签名来源） */
export interface ExternalSigner {
  address: string | null
  signMessage: ((message: string) => Promise<string>) | null
}

interface GatewayAuthState {
  accessToken: string | null
  isLoading: boolean
  error: string | null
  isAuthenticated: boolean
}

interface TenantInfo {
  id: string
  wallet_address: string
  status: string
}

interface PlanInfo {
  name: string
  slug: string
  quota_daily: number
  quota_used: number
  platform_models: { provider: string; model: string }[]
  byok_enabled: boolean
  rate_limit_rpm: number
  max_concurrent: number
}

interface OwnKeyInfo {
  id: string
  provider: string
  model: string
  label: string | null
  endpoint?: string | null
  is_active: boolean
  last_validated?: string | null
}

export interface GatewayContext {
  accessToken: string
  tenant: TenantInfo
  plan: PlanInfo | null
  ownKeys: OwnKeyInfo[]
  usageToday: {
    total_tokens: number
    total_tool_calls: number
  }
}

export function useGatewayAuth(
  gatewayUrl?: string,
  opts?: { lazy?: boolean },
  externalSigner?: ExternalSigner
) {
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  // PocketX MPC 会话（Provider 可选，未挂载时返回 null）
  const pocketx = useOptionalPocketxWallet()
  const pocketxSigner = pocketx?.signer ?? null

  // 签名来源优先级：显式 externalSigner > wagmi（已连接）> PocketX MPC
  const hasExternal = !!(externalSigner && externalSigner.address)
  const hasWagmi = wagmiConnected && !!wagmiAddress
  const hasPocketx = !!pocketxSigner?.address
  const useExternal = hasExternal || (!hasWagmi && hasPocketx)
  const useWagmi = !hasExternal && hasWagmi

  const signerAddress = hasExternal
    ? externalSigner!.address
    : useWagmi
      ? wagmiAddress
      : (pocketxSigner?.address ?? null)
  const signMessage =
    hasExternal
      ? externalSigner!.signMessage
      : (hasPocketx ? pocketxSigner!.signMessage : null)
  const signerConnected = useExternal ? !!signerAddress : wagmiConnected

  const [state, setState] = useState<GatewayAuthState>({
    accessToken: null,
    isLoading: false,
    error: null,
    isAuthenticated: false,
  })
  const [context, setContext] = useState<GatewayContext | null>(null)
  const tokenRef = useRef<string | null>(null)
  const expiringRef = useRef(false)
  const authInFlightRef = useRef(false)

  const authenticate = useCallback(async (force = false) => {
    // wagmi 路径需要 walletClient；外部签名器路径需要 signMessage
    if (!gatewayUrl || !signerConnected || !signerAddress || (useExternal ? !signMessage : !walletClient)) {
      setState({ accessToken: null, isLoading: false, error: null, isAuthenticated: false })
      setContext(null)
      return
    }

    // Coalesce concurrent authenticate() runs. isConnected/address/walletClient settle in
    // rapid succession after connect, so the mount effect can invoke authenticate twice in
    // flight. Each call fetches its own challenge; the second overwrites the first's nonce
    // on the gateway, so the first verify returns 401 and whichever call resolves last wins
    // the state — leaving isAuthenticated=false even though a later verify succeeded.
    // Only the first in-flight attempt runs; later calls during that window are no-ops.
    if (authInFlightRef.current) return
    authInFlightRef.current = true

    // 复用已持久化 token（同一钱包地址）：校验通过则直接恢复会话，不再弹签名
    if (!force) {
      const stored = getStoredCToken(signerAddress)
      if (stored) {
        try {
          const detailRes = await fetch(`${gatewayUrl}/api/v1/tenant/me`, {
            headers: { Authorization: `Bearer ${stored}` },
          })
          if (detailRes.ok) {
            const detail = await detailRes.json() as {
              tenant: TenantInfo
              plan: PlanInfo | null
              own_keys: OwnKeyInfo[]
              usage_today: { total_tokens: number; total_tool_calls: number }
            }
            tokenRef.current = stored
            setContext({
              accessToken: stored,
              tenant: detail.tenant,
              plan: detail.plan,
              ownKeys: detail.own_keys || [],
              usageToday: detail.usage_today || { total_tokens: 0, total_tool_calls: 0 },
            })
            setState({ accessToken: stored, isLoading: false, error: null, isAuthenticated: true })
            authInFlightRef.current = false
            return
          }
        } catch {
          /* token 校验失败则走完整签名流程 */
        }
      }
    }

    setState(prev => ({ ...prev, isLoading: true, error: null }))

    try {
      const challengeRes = await fetch(`${gatewayUrl}/api/v1/auth/challenge?address=${signerAddress}`)
      const { challenge, timestamp } = await challengeRes.json() as { challenge: string; timestamp: number }

      const signature = useExternal
        ? await signMessage!(challenge)
        : await walletClient!.signMessage({
            account: walletClient!.account!,
            message: challenge,
          })

      const verifyRes = await fetch(`${gatewayUrl}/api/v1/auth/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wallet_address: signerAddress,
          signature,
          timestamp,
          nonce: challenge.split(':').pop(),
        }),
      })
      const data = await verifyRes.json() as {
        access_token: string
        expires_in: number
        tenant: TenantInfo
      }

      if (!verifyRes.ok) throw new Error((data as unknown as { error: string }).error)

      tokenRef.current = data.access_token
      storeCToken(signerAddress, data.access_token)

      const detailRes = await fetch(`${gatewayUrl}/api/v1/tenant/me`, {
        headers: { Authorization: `Bearer ${data.access_token}` },
      })
      const detail = await detailRes.json() as {
        plan: PlanInfo | null
        own_keys: OwnKeyInfo[]
        usage_today: { total_tokens: number; total_tool_calls: number }
      }

      setContext({
        accessToken: data.access_token,
        tenant: data.tenant,
        plan: detail.plan,
        ownKeys: detail.own_keys || [],
        usageToday: detail.usage_today || { total_tokens: 0, total_tool_calls: 0 },
      })
      setState({ accessToken: data.access_token, isLoading: false, error: null, isAuthenticated: true })
    } catch (err) {
      setState({
        accessToken: null,
        isLoading: false,
        error: err instanceof Error ? err.message : 'Authentication failed',
        isAuthenticated: false,
      })
      setContext(null)
    } finally {
      authInFlightRef.current = false
    }
  }, [gatewayUrl, signerConnected, signerAddress, signMessage, useExternal, walletClient])

  useEffect(() => {
    if (!opts?.lazy) authenticate()
  }, [authenticate, opts?.lazy])

  const refreshContext = useCallback(async () => {
    if (!tokenRef.current || !gatewayUrl) return
    try {
      const detailRes = await fetch(`${gatewayUrl}/api/v1/tenant/me`, {
        headers: { Authorization: `Bearer ${tokenRef.current}` },
      })
      if (detailRes.ok) {
        const detail = await detailRes.json() as {
          plan: PlanInfo | null
          own_keys: OwnKeyInfo[]
          usage_today: { total_tokens: number; total_tool_calls: number }
        }
        setContext(prev => prev ? { ...prev, plan: detail.plan, ownKeys: detail.own_keys, usageToday: detail.usage_today } : prev)
      } else if (detailRes.status === 401 && !expiringRef.current) {
        expiringRef.current = true
        authenticate()
        expiringRef.current = false
      }
    } catch { /* ignore */ }
  }, [gatewayUrl, authenticate])

  return { ...state, context, authenticate, refreshContext }
}
