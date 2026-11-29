// ---------------------------------------------------------------------------
// Actora — 统一鉴权契约（AuthProvider 提供实现，业务侧只依赖 useAuth）
// ---------------------------------------------------------------------------
// 设计要点（见 docs/WALLET_AUTH_AND_CHAIN_DESIGN.md §4.3）：
//   - 全局单例状态：同一钱包地址只保留一份登录态，所有组件共享；
//   - signIn 并发合并：同 intent + 地址只发一次 challenge；
//   - authFetch：仅 401 时重签一次并重放，重放仍 401 则登出；
//   - token 信封（含 exp）由 lib/gateway-token 持久化。
// ---------------------------------------------------------------------------

'use client'

import { createContext, useContext } from 'react'

export type AuthStatus = 'idle' | 'authenticating' | 'authenticated' | 'error'

/** 登录用途：user = C 端用户；partner = B 端租户（首次登录自动建 partner 租户）。 */
export type AuthIntent = 'user' | 'partner'

export interface AuthTenant {
  id: string
  wallet_address: string
  status: string
  kind?: string
}

export interface AuthPlan {
  name: string
  slug: string
  quota_daily: number
  quota_used: number
  quota_monthly?: number
  quota_month_used?: number
  max_agents?: number
  platform_models: { provider: string; model: string }[]
  byok_enabled: boolean
  rate_limit_rpm: number
  max_concurrent: number
  features?: Record<string, unknown>
}

export interface AuthOwnKey {
  id: string
  provider: string
  model: string
  label: string | null
  endpoint?: string | null
  is_active: boolean
  is_default: boolean
  last_validated?: string | null
}

/** `/api/v1/tenant/me` 的归一化结果（不含 accessToken，token 由 hook 单独暴露）。 */
export interface AuthContextData {
  tenant: AuthTenant
  plan: AuthPlan | null
  ownKeys: AuthOwnKey[]
  usageToday: { total_tokens: number; total_tool_calls: number }
  hostedAgents?: { used: number; limit: number; plan: string }
}

export interface AuthValue {
  status: AuthStatus
  /** 当前登录的钱包地址（小写）；未连接为 null。 */
  address: string | null
  /** Gateway JWT；未登录为 null。 */
  token: string | null
  /** token 过期时间（毫秒时间戳）。 */
  expiresAt: number | null
  error: string | null
  context: AuthContextData | null
  /** 仅在本次登录由网关新签发 API Key 时非空（B 端首次登录）。 */
  apiKey: string | null
  isNew: boolean
  /**
   * 登录并返回可用 JWT。
   * 已有有效 token 时只刷新 tenant 上下文、不弹签名；`force` 强制重签。
   * 返回 null 表示当前无法登录（未连接钱包 / 签名失败 / 用户拒绝）。
   */
  signIn(opts?: { intent?: AuthIntent; force?: boolean }): Promise<string | null>
  /** 清空内存登录态（保留本地 token 信封，便于下次快速恢复）。 */
  signOut(): void
  /** 带 Bearer 的网关请求；401 时自动重签一次并重放（每个请求只重放一次）。 */
  authFetch(path: string, init?: RequestInit): Promise<Response>
  /** 重新拉取 `/tenant/me`（401 时同样触发一次重签）。 */
  refreshContext(): Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within <AuthProvider>')
  return value
}
