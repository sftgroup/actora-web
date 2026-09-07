// ---------------------------------------------------------------------------
// Actora — usePartnerGatewayAuth Hook (R19.1)
// ---------------------------------------------------------------------------
// B-end wallet auth → Gateway JWT with intent='partner'.
// First sign-in auto-provisions a kind='partner' tenant (NO free plan, hashed
// API key returned exactly once). Existing tenants keep their kind — a wallet
// that already registered as a C-end user surfaces kind !== 'partner'.
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWalletClient } from 'wagmi'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { GATEWAY_URL } from '@/lib/gateway'

// 认证 token 持久化（按 intent+address 区分）：刷新页面时复用，避免每次重新签名
const TOKEN_KEY = (intent: string, addr: string) => `actora_gateway_token_${intent}_${addr.toLowerCase()}`

function getStoredToken(intent: string, addr: string): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY(intent, addr))
  } catch {
    return null
  }
}

function storeToken(intent: string, addr: string, token: string) {
  try {
    window.localStorage.setItem(TOKEN_KEY(intent, addr), token)
  } catch {
    /* ignore */
  }
}

interface AuthState {
  isLoading: boolean
  error: string | null
}

export interface PartnerPlan {
  name: string
  slug: string
  quota_daily: number
  quota_used: number
  rate_limit_rpm: number
  max_concurrent: number
  platform_models: { provider: string; model: string }[]
  byok_enabled: boolean
}

export interface PartnerContext {
  accessToken: string
  tenant: {
    id: string
    wallet_address: string
    status: string
    kind: string
  }
  /** null → no active subscription; platform LLM requires one (R19.3) */
  plan: PartnerPlan | null
  usageToday: { total_tokens: number; total_tool_calls: number }
  /** present only when this sign-in issued a brand-new key (shown once) */
  apiKey: string | null
  isNew: boolean
}

export function usePartnerGatewayAuth(opts?: { intent?: 'partner' | 'user' }) {
  const intent = opts?.intent ?? 'partner'
  const pocketx = usePocketxWallet()
  const { data: walletClient } = useWalletClient()
  const [state, setState] = useState<AuthState>({ isLoading: false, error: null })
  const [context, setContext] = useState<PartnerContext | null>(null)
  const tokenRef = useRef<string | null>(null)

  // 钱包来源：MPC 邮箱钱包（PocketX）优先；回退 wagmi 注入钱包（兼容遗留调用）。
  const address = pocketx.address ?? walletClient?.account?.address ?? null
  const isConnected = pocketx.isConnected || !!address

  const signMessage = useCallback(async (message: string): Promise<string> => {
    if (pocketx.isConnected && pocketx.signer) {
      return pocketx.signer.signMessage(message)
    }
    if (walletClient?.account) {
      return walletClient.signMessage({ account: walletClient.account, message })
    }
    throw new Error('No wallet connected')
  }, [pocketx.isConnected, pocketx.signer, walletClient])

  const authenticate = useCallback(async (force = false) => {
    if (!isConnected || !address) {
      setContext(null)
      setState({ isLoading: false, error: null })
      return
    }

    // 复用已持久化 token（同一钱包地址）：校验通过则直接恢复会话，不再弹签名
    if (!force) {
      const stored = getStoredToken(intent, address)
      if (stored) {
        try {
          const detailRes = await fetch(`${GATEWAY_URL}/api/v1/tenant/me`, {
            headers: { Authorization: `Bearer ${stored}` },
          })
          if (detailRes.ok) {
            const detail = await detailRes.json() as {
              tenant: PartnerContext['tenant']
              plan: PartnerPlan | null
              usage_today?: { total_tokens: number; total_tool_calls: number }
            }
            tokenRef.current = stored
            setContext({
              accessToken: stored,
              tenant: detail.tenant,
              plan: detail.plan ?? null,
              usageToday: detail.usage_today ?? { total_tokens: 0, total_tool_calls: 0 },
              apiKey: null,
              isNew: false,
            })
            setState({ isLoading: false, error: null })
            return
          }
        } catch {
          /* token 校验失败则走完整签名流程 */
        }
      }
    }

    setState({ isLoading: true, error: null })
    try {
      const challengeRes = await fetch(`${GATEWAY_URL}/api/v1/auth/challenge?address=${address}`)
      const { challenge, timestamp } = await challengeRes.json() as { challenge: string; timestamp: number }

      const signature = await signMessage(challenge)

      const verifyRes = await fetch(`${GATEWAY_URL}/api/v1/auth/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wallet_address: address,
          signature,
          timestamp,
          nonce: challenge.split(':').pop(),
          intent,
        }),
      })
      const data = await verifyRes.json() as {
        access_token: string
        api_key: string | null
        is_new: boolean
        tenant: PartnerContext['tenant']
        error?: string
      }
      if (!verifyRes.ok) throw new Error(data.error || 'B-end sign-in failed')

      tokenRef.current = data.access_token
      storeToken(intent, address, data.access_token)

      const detailRes = await fetch(`${GATEWAY_URL}/api/v1/tenant/me`, {
        headers: { Authorization: `Bearer ${data.access_token}` },
      })
      const detail = await detailRes.json() as {
        plan: PartnerPlan | null
        usage_today?: { total_tokens: number; total_tool_calls: number }
      }

      setContext({
        accessToken: data.access_token,
        tenant: data.tenant,
        plan: detail.plan ?? null,
        usageToday: detail.usage_today ?? { total_tokens: 0, total_tool_calls: 0 },
        apiKey: data.api_key ?? null,
        isNew: Boolean(data.is_new),
      })
      setState({ isLoading: false, error: null })
    } catch (err) {
      setState({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Authentication failed',
      })
      setContext(null)
    }
  }, [intent, isConnected, address, signMessage])

  useEffect(() => {
    authenticate()
  }, [authenticate])

  return { isConnected, ...state, context, authenticate }
}
