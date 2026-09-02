// ---------------------------------------------------------------------------
// AgentX — PocketX 白标钱包（MPC 邮箱钱包）上下文
// ---------------------------------------------------------------------------
// 全局单例：管理 MPC 邮箱钱包会话（email + owner EOA 地址），创建 MPC 签名器，
// 预计算 Kernel 智能账户地址。会话仅持久化 email/address（不存任何私钥/签名）。
// useGatewayAuth 消费本上下文的 signer 完成 Gateway 鉴权。
// ---------------------------------------------------------------------------

'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Signer } from '@/lib/pocketx/client'
import {
  createMpcSigner,
  predictSmartAccount,
  signChallenge,
  getSmartAccountBalance,
  transferFromSmartAccount,
} from '@/lib/pocketx/client'
import type { SmartAccountTransferParams, SmartAccountTransferResult } from '@/lib/pocketx/client'
import { registerOrRecoverMpcWallet, sendMpcCode } from '@/lib/pocketx/mpc'
import { POCKETX_SESSION_KEY } from '@/lib/pocketx/config'

interface PocketxWalletState {
  email: string | null
  address: string | null
  smartAccount: string | null
  /** 智能账户 Native OXA 余额（wei；查询失败为 null） */
  balanceWei: bigint | null
  /** 余额是否查询中 */
  isBalanceLoading: boolean
  isConnected: boolean
  isLoading: boolean
  error: string | null
  /** 供 Gateway 鉴权使用的签名器（address + signMessage(string)） */
  signer: { address: string; signMessage: (message: string) => Promise<string> } | null
  sendCode: (email: string) => Promise<void>
  connect: (email: string, code: string) => Promise<void>
  disconnect: () => void
  /** 刷新智能账户余额（A-3） */
  refreshBalance: () => Promise<void>
  /** 智能账户转账（A-4：Native OXA / ERC-20） */
  transfer: (params: Omit<SmartAccountTransferParams, 'signer'>) => Promise<SmartAccountTransferResult>
}

const PocketxWalletContext = createContext<PocketxWalletState | null>(null)

function loadSession(): { email: string; address: string } | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(POCKETX_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { email?: string; address?: string }
    return parsed.email && parsed.address ? { email: parsed.email, address: parsed.address } : null
  } catch {
    return null
  }
}

function saveSession(email: string, address: string): void {
  try {
    window.localStorage.setItem(POCKETX_SESSION_KEY, JSON.stringify({ email, address }))
  } catch {
    /* storage may be unavailable in privacy mode */
  }
}

function clearSession(): void {
  try {
    window.localStorage.removeItem(POCKETX_SESSION_KEY)
  } catch {
    /* ignore */
  }
}

export function PocketxWalletProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState<string | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [smartAccount, setSmartAccount] = useState<string | null>(null)
  const [balanceWei, setBalanceWei] = useState<bigint | null>(null)
  const [isBalanceLoading, setIsBalanceLoading] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const signerRef = useRef<Signer | null>(null)

  /** 用 address + email 重建签名器并预测智能账户地址 */
  const bootSigner = useCallback(async (addr: string, mail: string) => {
    const signer = await createMpcSigner(addr, mail)
    signerRef.current = signer
    try {
      setSmartAccount(await predictSmartAccount(signer))
    } catch {
      // 智能账户预测失败不阻断登录（可能 RPC 暂不可达），address 仍可做 Gateway 鉴权
      setSmartAccount(null)
    }
  }, [])

  /** 查询智能账户 Native OXA 余额（A-3） */
  const refreshBalance = useCallback(async () => {
    const sa = smartAccount
    if (!sa) return
    setIsBalanceLoading(true)
    try {
      setBalanceWei(await getSmartAccountBalance(sa))
    } catch {
      setBalanceWei(null)
    } finally {
      setIsBalanceLoading(false)
    }
  }, [smartAccount])

  // 智能账户地址就绪后自动查询余额；登录成功后也刷新
  useEffect(() => {
    if (smartAccount) refreshBalance()
  }, [smartAccount, refreshBalance])

  // 挂载时恢复持久化会话（自动登录）
  useEffect(() => {
    const session = loadSession()
    if (!session) return
    let cancelled = false
    setError(null)
    bootSigner(session.address, session.email)
      .then(() => {
        if (cancelled) return
        setEmail(session.email)
        setAddress(session.address)
      })
      .catch(() => {
        if (cancelled) return
        clearSession()
        setError('Failed to restore PocketX session')
      })
    return () => {
      cancelled = true
    }
  }, [bootSigner])

  const sendCode = useCallback(async (mail: string) => {
    setError(null)
    await sendMpcCode(mail)
  }, [])

  const connect = useCallback(async (mail: string, code: string) => {
    setIsLoading(true)
    setError(null)
    try {
      // 新邮箱走 register，已注册走 recover（同一邮箱 → 同一 MPC owner 地址）
      const { address: addr } = await registerOrRecoverMpcWallet(mail, code)
      await bootSigner(addr, mail)
      setEmail(mail)
      setAddress(addr)
      saveSession(mail, addr)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PocketX connect failed')
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [bootSigner])

  const disconnect = useCallback(() => {
    signerRef.current = null
    setEmail(null)
    setAddress(null)
    setSmartAccount(null)
    setBalanceWei(null)
    setIsBalanceLoading(false)
    setError(null)
    clearSession()
  }, [])

  /** 智能账户转账（A-4）：复用 MPC 签名器，签名全程在 MPC 服务侧完成 */
  const transfer = useCallback(async (params: Omit<SmartAccountTransferParams, 'signer'>) => {
    const signer = signerRef.current
    if (!signer) throw new Error('PocketX not connected')
    const result = await transferFromSmartAccount({ ...params, signer })
    // 转账完成后刷新余额
    if (smartAccount) refreshBalance()
    return result
  }, [smartAccount, refreshBalance])

  const value: PocketxWalletState = {
    email,
    address,
    smartAccount,
    balanceWei,
    isBalanceLoading,
    isConnected: !!address,
    isLoading,
    error,
    signer: address
      ? {
          address,
          signMessage: (message: string) => {
            if (!signerRef.current) return Promise.reject(new Error('No PocketX signer'))
            return signChallenge(signerRef.current, message)
          },
        }
      : null,
    sendCode,
    connect,
    disconnect,
    refreshBalance,
    transfer,
  }

  return <PocketxWalletContext.Provider value={value}>{children}</PocketxWalletContext.Provider>
}

export function usePocketxWallet(): PocketxWalletState {
  const ctx = useContext(PocketxWalletContext)
  if (!ctx) throw new Error('usePocketxWallet must be used within PocketxWalletProvider')
  return ctx
}

/** 非抛错版本：Provider 未挂载时返回 null（供 useGatewayAuth 可选消费） */
export function useOptionalPocketxWallet(): PocketxWalletState | null {
  return useContext(PocketxWalletContext)
}
