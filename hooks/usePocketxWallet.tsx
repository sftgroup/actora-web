// ---------------------------------------------------------------------------
// Actora — PocketX 白标钱包（MPC 邮箱钱包）上下文
// ---------------------------------------------------------------------------
// 全局单例：管理 MPC 邮箱钱包会话（email + owner EOA 地址），创建 MPC 签名器，
// 预计算 Kernel 智能账户地址。会话仅持久化 email/address（不存任何私钥/签名）。
// useGatewayAuth 消费本上下文的 signer 完成 Gateway 鉴权。
// ---------------------------------------------------------------------------

'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ChainAAConfig } from '@0xinfrax/aa-sdk'
import type { FeatureSet, Brand } from '@pocketx/sdk'
import type { Signer } from '@/lib/pocketx/client'
import { ACTORA_BRAND } from '@/lib/pocketx/brand'
import {
  createMpcSigner,
  predictSmartAccount,
  signChallenge,
  getSmartAccountBalance,
  transferFromSmartAccount,
  resolveChainConfig,
  getWalletChains,
  DEFAULT_CHAIN_ALIAS,
} from '@/lib/pocketx/client'
import type {
  SmartAccountTransferParams,
  SmartAccountTransferResult,
  WalletChainOption,
} from '@/lib/pocketx/client'
import { registerOrRecoverMpcWallet, sendMpcCode } from '@/lib/pocketx/mpc'
import { POCKETX_SESSION_KEY } from '@/lib/pocketx/config'
import { resolveWalletFeatures, toggleWalletFeature, type WalletFeatureId } from '@/lib/pocketx/features'
import i18n from '@/lib/i18n'
import {
  enableSessionKey,
  disableSessionKey,
  ANY_TARGET,
  type WalletSessionRecord,
  type EnableSessionKeyParams,
  type EnableSessionKeyResult,
  type DisableSessionKeyResult,
} from '@/lib/pocketx/session'

/** session 记录持久化 key（按钱包地址隔离） */
const sessionsKey = (address: string) => `pocketx-sessions-${address.toLowerCase()}`

function loadSessions(address: string): WalletSessionRecord[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(sessionsKey(address))
    if (!raw) return []
    const parsed = JSON.parse(raw) as WalletSessionRecord[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveSessions(address: string, sessions: WalletSessionRecord[]): void {
  try {
    window.localStorage.setItem(sessionsKey(address), JSON.stringify(sessions))
  } catch {
    /* storage may be unavailable in privacy mode */
  }
}

interface PocketxWalletState {
  email: string | null
  address: string | null
  smartAccount: string | null
  /** 智能账户 Native 余额（wei；查询失败为 null） */
  balanceWei: bigint | null
  /** 余额是否查询中 */
  isBalanceLoading: boolean
  /** 当前链别名（B-2 多链，缺省 'oxachain'） */
  chainAlias: string
  /** 当前链配置（Kernel/bundler/entryPoint 等） */
  chainConfig: ChainAAConfig
  /** 可切换链列表（B-2） */
  chains: WalletChainOption[]
  /** 功能开关集合（B-4：chat/transfer/sessionKey/multiChain） */
  features: FeatureSet
  /** 白标品牌（C-3：name/primaryColor 驱动钱包 UI 主题） */
  brand: Brand
  /** 已授权 SessionKey 会话（B-1，localStorage 持久化） */
  sessions: WalletSessionRecord[]
  isConnected: boolean
  isLoading: boolean
  error: string | null
  /** 供 Gateway 鉴权使用的签名器（address + signMessage(string)） */
  signer: { address: string; signMessage: (message: string) => Promise<string> } | null
  sendCode: (email: string) => Promise<void>
  connect: (email: string, code: string) => Promise<void>
  disconnect: () => void
  /** 切换链（B-2）：切换后重预测智能账户 + 刷新余额 */
  setChain: (alias: string) => Promise<void>
  /** 按用户 toggle 钱包功能开关（B-4 L2，持久化） */
  setFeature: (id: WalletFeatureId, on: boolean) => void
  /** 钱包内 SessionKey 授权（B-1：限额/有效期，owner MPC 签名） */
  enableSession: (params: Omit<EnableSessionKeyParams, 'ownerSigner' | 'chainConfig' | 'account'>) => Promise<EnableSessionKeyResult>
  /** 撤销 SessionKey（B-1） */
  disableSession: (sessionId: string) => Promise<DisableSessionKeyResult>
  /** 刷新智能账户余额（A-3） */
  refreshBalance: () => Promise<void>
  /** 智能账户转账（A-4：Native / ERC-20） */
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
  const [chainAlias, setChainAlias] = useState<string>(DEFAULT_CHAIN_ALIAS)
  const [features, setFeatures] = useState<FeatureSet>(() => resolveWalletFeatures())
  const [sessions, setSessions] = useState<WalletSessionRecord[]>([])
  const signerRef = useRef<Signer | null>(null)

  /** 当前链配置（B-2；切换链时更新） */
  const chainConfig = useMemo(() => resolveChainConfig(chainAlias), [chainAlias])
  /** 可切换链列表（B-2） */
  const chains = useMemo(() => getWalletChains(), [])

  /** 按用户 toggle 钱包功能开关（B-4 L2，localStorage 持久化） */
  const setFeature = useCallback((id: WalletFeatureId, on: boolean) => {
    setFeatures(toggleWalletFeature(id, on))
  }, [])

  /** 用 address + email 重建签名器并预测当前链的智能账户地址 */
  const bootSigner = useCallback(async (addr: string, mail: string, cfg: ChainAAConfig) => {
    const signer = await createMpcSigner(addr, mail)
    signerRef.current = signer
    try {
      setSmartAccount(await predictSmartAccount(signer, undefined, cfg))
    } catch {
      // 智能账户预测失败不阻断登录（可能 RPC 暂不可达），address 仍可做 Gateway 鉴权
      setSmartAccount(null)
    }
  }, [])

  /** 切换链：更新配置 → 重预测智能账户（地址绑定 chainId）→ 刷新余额 */
  const setChain = useCallback(async (alias: string) => {
    if (alias === chainAlias) return
    setChainAlias(alias)
    const cfg = resolveChainConfig(alias)
    const signer = signerRef.current
    if (!signer) return
    try {
      setSmartAccount(await predictSmartAccount(signer, undefined, cfg))
    } catch {
      setSmartAccount(null)
    }
  }, [chainAlias])

  /** 查询智能账户当前链 Native 余额（A-3） */
  const refreshBalance = useCallback(async () => {
    const sa = smartAccount
    if (!sa) return
    setIsBalanceLoading(true)
    try {
      setBalanceWei(await getSmartAccountBalance(sa, chainConfig))
    } catch {
      setBalanceWei(null)
    } finally {
      setIsBalanceLoading(false)
    }
  }, [smartAccount, chainConfig])

  // 智能账户地址或链切换后自动查询余额；登录成功后也刷新
  useEffect(() => {
    if (smartAccount) refreshBalance()
  }, [smartAccount, chainAlias, refreshBalance])

  // address 变化时加载该钱包的 SessionKey 会话记录（B-1）；登出清空
  useEffect(() => {
    if (address) setSessions(loadSessions(address))
    else setSessions([])
  }, [address])

  // 挂载时恢复持久化会话（自动登录）
  useEffect(() => {
    const session = loadSession()
    if (!session) return
    let cancelled = false
    setError(null)
    bootSigner(session.address, session.email, chainConfig)
      .then(() => {
        if (cancelled) return
        setEmail(session.email)
        setAddress(session.address)
      })
      .catch(() => {
        if (cancelled) return
        clearSession()
        setError(i18n.t('usePocketxWallet.restoreFailed'))
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      await bootSigner(addr, mail, chainConfig)
      setEmail(mail)
      setAddress(addr)
      saveSession(mail, addr)
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t('usePocketxWallet.connectFailed'))
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [bootSigner, chainConfig])

  const disconnect = useCallback(() => {
    signerRef.current = null
    setEmail(null)
    setAddress(null)
    setSmartAccount(null)
    setBalanceWei(null)
    setIsBalanceLoading(false)
    setSessions([])
    setError(null)
    clearSession()
  }, [])

  /** 智能账户转账（A-4）：复用 MPC 签名器，签名全程在 MPC 服务侧完成 */
  const transfer = useCallback(async (params: Omit<SmartAccountTransferParams, 'signer'>) => {
    const signer = signerRef.current
    if (!signer) throw new Error(i18n.t('usePocketxWallet.notConnected'))
    const result = await transferFromSmartAccount({ ...params, signer, chainConfig })
    // 转账完成后刷新余额
    if (smartAccount) refreshBalance()
    return result
  }, [smartAccount, refreshBalance, chainConfig])

  /** 钱包内 SessionKey 授权（B-1）：owner MPC 签名 enable digest，授权后保存记录 */
  const enableSession = useCallback(async (params: Omit<EnableSessionKeyParams, 'ownerSigner' | 'chainConfig' | 'account'>) => {
    const signer = signerRef.current
    if (!signer) throw new Error(i18n.t('usePocketxWallet.notConnected'))
    if (!smartAccount) throw new Error(i18n.t('usePocketxWallet.smartAccountNotReady'))
    if (!address) throw new Error(i18n.t('usePocketxWallet.notConnected'))
    const result = await enableSessionKey({
      ...params,
      ownerSigner: signer,
      chainConfig,
      account: smartAccount as `0x${string}`,
    })
    // 上链失败（收到 failed 回执）不保存记录，向上抛错
    if (result.receiptStatus === 'failed') {
      throw new Error(i18n.t('usePocketxWallet.sessionEnableFailed'))
    }
    const now = Math.floor(Date.now() / 1000)
    const record: WalletSessionRecord = {
      sessionId: result.sessionId,
      signer: result.signer,
      privateKey: result.privateKey,
      validAfter: params.validAfter ?? now,
      validUntil: params.validUntil ?? now + 30 * 24 * 3600,
      valueLimitWei: (params.valueLimitWei ?? BigInt(0)).toString(),
      dailyLimitWei: (params.dailyLimitWei ?? BigInt(0)).toString(),
      target: params.target ?? ANY_TARGET,
      chainId: chainConfig.chainId,
      createdAt: now,
      status: 'enabled',
    }
    setSessions(prev => {
      const next = [...prev, record]
      saveSessions(address, next)
      return next
    })
    return result
  }, [smartAccount, chainConfig, address])

  /** 撤销 SessionKey（B-1）：owner MPC 签名 disable op，更新记录状态 */
  const disableSession = useCallback(async (sessionId: string) => {
    const signer = signerRef.current
    if (!signer) throw new Error(i18n.t('usePocketxWallet.notConnected'))
    if (!smartAccount) throw new Error(i18n.t('usePocketxWallet.smartAccountNotReady'))
    if (!address) throw new Error(i18n.t('usePocketxWallet.notConnected'))
    const result = await disableSessionKey({
      ownerSigner: signer,
      chainConfig,
      account: smartAccount as `0x${string}`,
      sessionId,
    })
    setSessions(prev => {
      const next = prev.map(s => (s.sessionId === sessionId ? { ...s, status: 'disabled' as const } : s))
      saveSessions(address, next)
      return next
    })
    return result
  }, [smartAccount, chainConfig, address])

  const value: PocketxWalletState = {
    email,
    address,
    smartAccount,
    balanceWei,
    isBalanceLoading,
    chainAlias,
    chainConfig,
    chains,
    features,
    brand: ACTORA_BRAND,
    sessions,
    isConnected: !!address,
    isLoading,
    error,
    signer: address
      ? {
          address,
          signMessage: (message: string) => {
            if (!signerRef.current) return Promise.reject(new Error(i18n.t('usePocketxWallet.noSigner')))
            return signChallenge(signerRef.current, message)
          },
        }
      : null,
    sendCode,
    connect,
    disconnect,
    setChain,
    setFeature,
    enableSession,
    disableSession,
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
