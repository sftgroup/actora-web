// ---------------------------------------------------------------------------
// Actora — AuthProvider（全局唯一登录态）
// ---------------------------------------------------------------------------
// 取代 useGatewayAuth / usePartnerGatewayAuth 各自的登录实现（见
// docs/WALLET_AUTH_AND_CHAIN_DESIGN.md §4.3）：
//   - 同一钱包地址只保留一份登录态，所有组件共享；
//   - signIn 并发合并（模块级 Map，覆盖多组件实例）；
//   - token 信封（含 exp）持久化在 lib/gateway-token；
//   - authFetch 只在 401 时重签一次并重放，重放仍 401 则登出。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import type { WalletClient } from 'viem'
import { AUTH_MESSAGE_VERSION, AUTH_VERSION_HEADER } from '@actora/sdk/auth'
import { ApiKeyRevealModal } from './ApiKeyRevealModal'
import {
  AuthContext,
  type AuthContextData,
  type AuthIntent,
  type AuthOwnKey,
  type AuthPlan,
  type AuthStatus,
  type AuthTenant,
  type AuthValue,
} from '@/hooks/useAuth'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'
import { gatewayTokenKey, getGatewayToken, setGatewayToken } from '@/lib/gateway-token'

interface TenantMeResponse {
  tenant: AuthTenant
  plan: AuthPlan | null
  own_keys?: AuthOwnKey[]
  usage_today?: { total_tokens: number; total_tool_calls: number }
  hosted_agents?: { used: number; limit: number; plan: string }
}

interface SessionResult {
  token: string
  expiresIn: number | null
  context: AuthContextData | null
  apiKey: string | null
  isNew: boolean
}

interface SignInOptions {
  intent?: AuthIntent
  force?: boolean
}

/** 并发合并：同 intent + 地址只发一次 challenge（模块级，跨组件实例共享）。 */
const inflightSignIn = new Map<string, Promise<SessionResult>>()
/** `/tenant/me` 并发合并：同一 token 的并发刷新共享一次请求。 */
let inflightContext: { token: string; promise: Promise<AuthContextData | null> } | null = null

function normalizeContext(data: TenantMeResponse): AuthContextData {
  return {
    tenant: data.tenant,
    plan: data.plan ?? null,
    ownKeys: data.own_keys ?? [],
    usageToday: data.usage_today ?? { total_tokens: 0, total_tool_calls: 0 },
    hostedAgents: data.hosted_agents,
  }
}

async function fetchContext(token: string): Promise<AuthContextData | null> {
  try {
    const res = await gatewayFetchAuthed('/api/v1/tenant/me', { token })
    if (!res.ok) return null
    return normalizeContext(await res.json() as TenantMeResponse)
  } catch {
    return null
  }
}

/** challenge → 钱包签名 → verify → /tenant/me（一次完整登录事务）。 */
async function requestSession(
  address: `0x${string}`,
  walletClient: WalletClient,
  intent: AuthIntent,
): Promise<SessionResult> {
  // 声明本站来源：网关据此构造 SIWE-lite 消息并校验域白名单（旧网关忽略该参数）。
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const challengeRes = await fetch(
    `${GATEWAY_URL}/api/v1/auth/challenge?address=${address}${origin ? `&origin=${encodeURIComponent(origin)}` : ''}`,
  )
  if (!challengeRes.ok) throw new Error('Failed to request sign-in challenge')
  const { challenge, message, timestamp, nonce } = await challengeRes.json() as {
    /** 旧格式挑战（兼容期） */
    challenge: string
    /** SIWE-lite 消息（新网关返回） */
    message?: string
    timestamp: number
    nonce?: string
  }

  // 优先签 SIWE-lite 消息，并在 verify 时声明协议版本；旧网关无 message → 沿用旧格式。
  const signature = await walletClient.signMessage({
    account: walletClient.account ?? address,
    message: message ?? challenge,
  })

  const verifyHeaders: Record<string, string> = { 'Content-Type': 'application/json' }
  if (message) verifyHeaders[AUTH_VERSION_HEADER] = String(AUTH_MESSAGE_VERSION)

  const verifyRes = await fetch(`${GATEWAY_URL}/api/v1/auth/verify`, {
    method: 'POST',
    headers: verifyHeaders,
    body: JSON.stringify({
      wallet_address: address,
      signature,
      timestamp,
      // 网关已返回 nonce 字段，不再从消息里截取（D6）。
      nonce: nonce ?? challenge.split(':').pop(),
      intent,
    }),
  })
  const data = await verifyRes.json() as {
    access_token?: string
    expires_in?: number
    api_key?: string | null
    is_new?: boolean
    tenant?: AuthTenant
    error?: string
  }
  if (!verifyRes.ok || !data.access_token) {
    throw new Error(data.error || 'Sign-in failed')
  }

  setGatewayToken(address, data.access_token, data.expires_in)
  const context = await fetchContext(data.access_token)
  return {
    token: data.access_token,
    expiresIn: data.expires_in ?? null,
    // /tenant/me 失败时仍用 verify 返回的 tenant 兜底，避免 B 端首次登录丢 API Key 展示。
    context: context ?? (data.tenant
      ? { tenant: data.tenant, plan: null, ownKeys: [], usageToday: { total_tokens: 0, total_tool_calls: 0 } }
      : null),
    apiKey: data.api_key ?? null,
    isNew: Boolean(data.is_new),
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { address } = useAccount()
  const { data: walletClient } = useWalletClient()

  const [status, setStatus] = useState<AuthStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<{ token: string; expiresAt: number | null } | null>(null)
  const [context, setContext] = useState<AuthContextData | null>(null)
  const [apiKey, setApiKey] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  /** 一次性 Key 弹窗是否已关闭（同一 key 只弹一次）。 */
  const [keyRevealDismissed, setKeyRevealDismissed] = useState(false)

  useEffect(() => {
    if (apiKey) setKeyRevealDismissed(false)
  }, [apiKey])

  const tokenRef = useRef<string | null>(null)
  const contextRef = useRef<AuthContextData | null>(null)
  /** 当前挂载的钱包地址（effect 判定用）。 */
  const currentAddressRef = useRef<string | null>(null)
  /** token 所属地址：避免「消费方先恢复、provider effect 后执行」时把会话清掉。 */
  const sessionAddressRef = useRef<string | null>(null)

  const adoptSession = useCallback((addr: string, token: string, expiresAt: number | null) => {
    sessionAddressRef.current = addr
    tokenRef.current = token
    setSession({ token, expiresAt })
    setStatus('authenticated')
    setError(null)
  }, [])

  const clearSession = useCallback(() => {
    sessionAddressRef.current = null
    tokenRef.current = null
    contextRef.current = null
    setSession(null)
    setContext(null)
    setApiKey(null)
    setIsNew(false)
  }, [])

  /** 拉取 `/tenant/me` 并写入上下文；同一 token 的并发请求合并为一次。 */
  const loadContext = useCallback(async (token: string): Promise<AuthContextData | null> => {
    if (inflightContext && inflightContext.token === token) return inflightContext.promise
    const entry = { token, promise: Promise.resolve(null) as Promise<AuthContextData | null> }
    entry.promise = fetchContext(token).then((ctx) => {
      if (inflightContext === entry) inflightContext = null
      if (ctx) {
        contextRef.current = ctx
        setContext(ctx)
      }
      return ctx
    })
    inflightContext = entry
    return entry.promise
  }, [])

  /**
   * 登录并返回 JWT。
   * - 已有未过期 token：只补一次 tenant 上下文（不弹签名）；
   * - `force` 或 token 缺失/失效：走完整签名流程。
   * 返回值 null 表示当前无法登录（未连接钱包 / 签名失败 / 用户拒绝）。
   */
  const signIn = useCallback(async (opts: SignInOptions = {}): Promise<string | null> => {
    const intent = opts.intent ?? 'user'
    const force = opts.force ?? false
    const addr = address ? address.toLowerCase() as `0x${string}` : null
    if (!addr || !walletClient) return null

    if (!force) {
      // 内存 → 本地信封（消费方 effect 可能早于 provider 的恢复 effect 执行）
      const cached = tokenRef.current && sessionAddressRef.current === addr ? tokenRef.current : null
      const stored = cached ? null : getGatewayToken(addr)
      const usable = cached ?? (stored && stored.exp > Date.now() ? stored.token : null)
      if (usable) {
        if (!cached) adoptSession(addr, usable, stored?.exp ?? null)
        if (contextRef.current) return usable
        const ctx = await loadContext(usable)
        if (ctx) {
          // 旧裸字符串 token 校验通过后回写信封（下一次挂载可少打一次探测）
          if (stored?.legacy) setGatewayToken(addr, usable)
          return usable
        }
        // token 校验失败 → 继续走完整签名流程
      }
    }

    const key = `${intent}:${addr}`
    let pending = inflightSignIn.get(key)
    if (!pending) {
      setStatus('authenticating')
      setError(null)
      const created = requestSession(addr, walletClient, intent)
      pending = created
      inflightSignIn.set(key, created)
      created.then(
        (result) => {
          if (inflightSignIn.get(key) === created) inflightSignIn.delete(key)
          if (currentAddressRef.current !== addr) return
          adoptSession(
            addr,
            result.token,
            result.expiresIn ? Date.now() + result.expiresIn * 1000 : null,
          )
          setContext(result.context)
          contextRef.current = result.context
          setApiKey(result.apiKey)
          setIsNew(result.isNew)
        },
        (err: unknown) => {
          if (inflightSignIn.get(key) === created) inflightSignIn.delete(key)
          if (currentAddressRef.current !== addr) return
          setStatus('error')
          setError(err instanceof Error ? err.message : 'Sign-in failed')
          setContext(null)
          contextRef.current = null
        },
      )
    }

    try {
      return (await pending).token
    } catch {
      return null
    }
  }, [address, walletClient, adoptSession, loadContext])

  const signOut = useCallback(() => {
    clearSession()
    setStatus('idle')
    setError(null)
  }, [clearSession])

  const authFetch = useCallback(async (path: string, init?: RequestInit): Promise<Response> => {
    const url = path.startsWith('/') ? `${GATEWAY_URL}${path}` : `${GATEWAY_URL}/${path}`
    const send = (token: string | null) => {
      const headers = new Headers(init?.headers)
      if (token) headers.set('Authorization', `Bearer ${token}`)
      return fetch(url, { ...init, headers })
    }

    const first = await send(tokenRef.current)
    if (first.status !== 401) return first

    // 只对 401 重放一次：重签 → 重放；仍 401 则登出，避免死循环。
    const fresh = await signIn({ force: true })
    if (!fresh) return first
    const replay = await send(fresh)
    if (replay.status === 401) signOut()
    return replay
  }, [signIn, signOut])

  const refreshContext = useCallback(async () => {
    if (!tokenRef.current) return
    const res = await authFetch('/api/v1/tenant/me')
    if (!res.ok) return
    const ctx = normalizeContext(await res.json() as TenantMeResponse)
    contextRef.current = ctx
    setContext(ctx)
  }, [authFetch])

  // 地址变化：清空旧会话，尝试用本地信封静默恢复（不代签、不发请求）。
  useEffect(() => {
    const next = address?.toLowerCase() ?? null
    if (next === currentAddressRef.current) return
    currentAddressRef.current = next

    if (!next) {
      clearSession()
      setStatus('idle')
      setError(null)
      return
    }
    // 消费方的 signIn 可能已先一步恢复同一地址的会话，不要覆盖。
    if (sessionAddressRef.current === next && tokenRef.current) return

    clearSession()
    setError(null)
    const stored = getGatewayToken(next)
    if (stored && stored.exp > Date.now()) adoptSession(next, stored.token, stored.exp)
    else setStatus('idle')
  }, [address, adoptSession, clearSession])

  // 多标签页：其它标签页登录/刷新后同步 token。
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      const addr = currentAddressRef.current
      if (!addr || event.key !== gatewayTokenKey(addr)) return
      const stored = getGatewayToken(addr)
      if (!stored || stored.exp <= Date.now()) {
        tokenRef.current = null
        setSession(null)
        setStatus('idle')
        return
      }
      adoptSession(addr, stored.token, stored.exp)
      void loadContext(stored.token)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [adoptSession, loadContext])

  const value = useMemo<AuthValue>(() => ({
    status,
    address: address?.toLowerCase() ?? null,
    token: session?.token ?? null,
    expiresAt: session?.expiresAt ?? null,
    error,
    context,
    apiKey,
    isNew,
    signIn,
    signOut,
    authFetch,
    refreshContext,
  }), [status, address, session, error, context, apiKey, isNew, signIn, signOut, authFetch, refreshContext])

  return (
    <AuthContext.Provider value={value}>
      {children}
      {/* 新租户首次登录：明文 Key 仅此一次，必须让用户看到（/start 页自带卡片）。 */}
      {isNew && apiKey && !keyRevealDismissed && (
        <ApiKeyRevealModal apiKey={apiKey} onDismiss={() => setKeyRevealDismissed(true)} />
      )}
    </AuthContext.Provider>
  )
}
