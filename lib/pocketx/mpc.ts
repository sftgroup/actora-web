// ---------------------------------------------------------------------------
// Actora — PocketX MPC 服务客户端（v2）
// ---------------------------------------------------------------------------
// 对齐 pocketx-wallet/packages/mpc-server/server.js 的 v2 契约：
//   POST /api/v2/mpc/send-code  { email }
//   GET  /api/v2/mpc/status     ?email=      → { exists, address, walletId }
//   POST /api/v2/mpc/register   { email, code } → { email, address, walletId }
//   POST /api/v2/mpc/recover    { email, code } → { email, address, walletId }
// 返回体统一 { code, message?, data? }；code !== 0 视为业务错误。
// ---------------------------------------------------------------------------

import { MPC_SERVICE_URL } from './config'

export interface MpcWalletInfo {
  email: string
  address: string
  walletId: string
}

export interface MpcStatusResult {
  exists: boolean
  address?: string
  walletId?: string
}

interface MpcApiResponse<T> {
  code: number
  message?: string
  data?: T
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${MPC_SERVICE_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) throw new Error(`MPC service HTTP ${res.status}`)
  const json = (await res.json()) as MpcApiResponse<T>
  if (json.code !== 0) {
    throw new Error(json.message || `MPC service error (code ${json.code})`)
  }
  return json.data as T
}

/** 发送邮箱验证码（5 分钟有效；dev 下 888888 可绕过） */
export async function sendMpcCode(email: string): Promise<void> {
  await call<{ message: string }>('/api/v2/mpc/send-code', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

/** 查询邮箱是否已注册（决定走 register 还是 recover） */
export async function getMpcStatus(email: string): Promise<MpcStatusResult> {
  const data = await call<{ exists: boolean; address?: string; walletId?: string }>(
    `/api/v2/mpc/status?email=${encodeURIComponent(email)}`
  )
  return { exists: data.exists, address: data.address, walletId: data.walletId }
}

/** 注册（新邮箱）或恢复（已注册）MPC 钱包，返回 MPC owner EOA 地址 */
export async function registerOrRecoverMpcWallet(
  email: string,
  code: string
): Promise<MpcWalletInfo> {
  const status = await getMpcStatus(email)
  const path = status.exists ? '/api/v2/mpc/recover' : '/api/v2/mpc/register'
  const data = await call<MpcWalletInfo>(path, {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  })
  return data
}
