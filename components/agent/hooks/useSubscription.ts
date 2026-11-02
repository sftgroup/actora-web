// components/agent/hooks/useSubscription.ts — ERC8004SubscriptionManager compatible
// Keeps the stable surface API used by existing callers while aligning to the current contract.
'use client'

import { useWriteContract, useAccount, usePublicClient, useWalletClient } from 'wagmi'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useContractTx } from '@/hooks/useContractTx'
import { SubscriptionManager } from '@actora/sdk'
import { SUBSCRIPTION_MANAGER_ABI, PRICE_ORACLE_ABI } from '@/abis/SubscriptionManager'
import { ERC20_ABI } from '@/abis/ERC20'
import type { Address } from 'viem'

import { ZERO_ADDRESS } from './contract-address'
import {
  SUBSCRIPTION_MANAGER_ADDRESS as CONTRACT_ADDR,
  SUBSCRIPTION_MANAGER_BSC_ADDRESS,
  SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS,
  SUBSCRIPTION_MANAGER_BASE_ADDRESS,
  CHAIN_ID_BY_CHAIN,
  DEFAULT_CHAIN_KEY,
  normalizePayToken,
} from '@/lib/contract-addresses'
import { GATEWAY_URL } from '@/lib/gateway'

/** 订阅链 → SubscriptionManager 合约地址（与前端 contract-addresses / 网关对齐） */
const SM_ADDRESS_BY_CHAIN: Record<SubscriptionChain, `0x${string}`> = {
  bsc: SUBSCRIPTION_MANAGER_BSC_ADDRESS,
  ethereum: SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS,
  base: SUBSCRIPTION_MANAGER_BASE_ADDRESS,
}

/** 订阅链（与网关 chain 白名单一致） */
export type SubscriptionChain = 'bsc' | 'ethereum' | 'base'

// ── Types (stable v1 surface + v2 additions) ─────────────────────────────
export interface Subscription {
  subscriptionId: number; planId?: number; agentId: number
  subscriber: string; status: number; startDate?: number
  nextBillingDate?: number; endDate?: number
  startedAt?: number; expiresAt?: number; period?: string
  currentUsage?: number; totalPaid: bigint; createdAt: number
}
export interface SubscriptionPlan {
  planId: number; agentId: number; creator?: string
  name?: string; description?: string; price: bigint
  period?: string; active?: boolean; payToken?: string; trialDays?: number
  /** v1 dashboard-only fields (not on-chain for v2 plans) */
  token?: string; billingPeriod?: BillingPeriod; maxUsage?: number; createdAt?: number
}
export interface SubscriptionStats {
  totalSubscriptions: bigint; activeSubscriptions: bigint
  totalRevenue: bigint; monthlyRecurringRevenue: bigint
}
export interface SubscriptionDetailV2 {
  subscriptionId: number; planId: number; subscriber: string; agentId: number
  status: number; planType: number
  startedAt: number; nextBillingDate: number; endDate: number
  period: string; payToken: string; amountPaid: bigint
  currentPeriodUsage: number; totalUsage: number; remainingUsage: number
  lastPaymentDate: number
}
export enum SubscriptionStatus { Active=0,Cancelled=1,Expired=2,PaymentFailed=3,Suspended=4 }
export enum BillingPeriod { Daily=0,Weekly=1,Monthly=2,Quarterly=3,Yearly=4 }

// 链上 BillingPeriod 是数值枚举（0=Daily … 4=Yearly），直接透传。
export const BILLING_PERIOD_TO_ONCHAIN: Record<BillingPeriod, number> = {
  [BillingPeriod.Daily]: 0,
  [BillingPeriod.Weekly]: 1,
  [BillingPeriod.Monthly]: 2,
  [BillingPeriod.Quarterly]: 3,
  [BillingPeriod.Yearly]: 4,
}

/** 链上 BillingPeriod 枚举 → 周期名（与合约一致） */
const BILLING_PERIOD_NAMES = ['day', 'week', 'month', 'quarter', 'year'] as const
/** 合约 gracePeriod 默认值（3 天） */
const GRACE_PERIOD_SECONDS = 3 * 24 * 60 * 60

export interface UseSubscriptionReturn {
  createSubscriptionPlan: (agentId:number,name:string,desc:string,token:string,price:bigint,period:BillingPeriod,maxUsage:number,chain?:SubscriptionChain) => Promise<`0x${string}`|undefined>
  getPlan: (planId:number) => Promise<SubscriptionPlan|null>
  getAgentPlans: (agentId:number, chain?:string) => Promise<SubscriptionPlan[]>
  getAgentSubscriptionStats: (agentId:number, chain?:string) => Promise<SubscriptionStats|null>
  subscribe: (planId:number,value?:bigint,chain?:SubscriptionChain,payToken?:string) => Promise<`0x${string}`|undefined>
  cancelSubscription: (subscriptionId:number) => Promise<`0x${string}`|undefined>
  getSubscription: (subscriptionId:number) => Promise<Subscription|null>
  getUserSubscriptions: () => Promise<Subscription[]>
  isSubscriptionActive: (subscriptionId:number) => Promise<boolean>
  getSubscriptionDetail: (subscriptionId:number) => Promise<SubscriptionDetailV2|null>
  getPlatformFeeBps: () => Promise<number>
  isTokenWhitelisted: (token:`0x${string}`) => Promise<boolean>
  userSubscriptions: Subscription[]
  agentPlans: SubscriptionPlan[]
  subscriptionStats: SubscriptionStats|null
  isCreatingPlan: boolean; isSubscribing: boolean
  isCancellingSubscription: boolean
  isLoading: boolean; error: Error|null
  transactionHash: `0x${string}`|undefined
  isConfirming: boolean; isConfirmed: boolean
  refetchData: () => Promise<void>; resetState: () => void
}

// ── Channel attribution (docs/payment-architecture.md §6) ─────────────────
// Referring channel comes from `?ref=CHANNEL_ID` URL param (set when the
// third-party platform sends the user) or a previously stored value.
function resolveChannelRef(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const urlRef = new URLSearchParams(window.location.search).get('ref')
    if (urlRef) {
      // 落地页带来的 ?ref= 存下来，后续页面跳转（query 丢失）仍能归因。
      try { window.localStorage.setItem('actora_channel_ref', urlRef) } catch { /* 隐私模式 */ }
      return urlRef
    }
    return window.localStorage.getItem('actora_channel_ref')
  } catch {
    return null
  }
}

// Report a completed subscription to the Gateway so the channel gets its
// share. Fire-and-forget: attribution must never block the subscribe flow.
// 链上订阅与 x402 中心化订阅共用；tenant-plan 无 agentId，不参与归因。
export async function reportChannelAttribution(opts: { subscriber: string; agentId: number; planId?: number }): Promise<void> {
  const channelId = resolveChannelRef()
  if (!channelId) return
  const base = GATEWAY_URL
  try {
    await fetch(`${base}/api/v1/channel/attribute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscriber: opts.subscriber, agentId: opts.agentId, planId: opts.planId, channelId }),
    })
  } catch {
    // ignore — attribution is best-effort
  }
}

// ── Hook ──────────────────────────────────────────────────────────────────
export function useSubscription(): UseSubscriptionReturn {
  const { address, isConnected } = useAccount()
  const publicClient = usePublicClient()
  const [error, setError] = useState<Error|null>(null)
  const [subs, setSubs] = useState<Subscription[]>([])
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [stats, setStats] = useState<SubscriptionStats|null>(null)
  // getAgentPlans / getAgentSubscriptionStats 最近一次的查询上下文，
  // 供无参 refetchData 重放（无需触发重渲染，故用 ref 保存）。
  const lastAgentQuery = useRef<{ agentId: number; chain: string } | null>(null)

  const [isSubbing, setIsSubbing] = useState(false)
  const { writeContractAsync: cancelAsync, isPending: isCanceling, error: cancelErr } = useWriteContract()
  const { writeContractAsync: createAsync, isPending: isCreating } = useWriteContract()
  const { writeContractAsync: approveAsync } = useWriteContract() // ERC20 approve（稳定币订阅）
  // 统一的交易确认状态（公共 hook：transactionHash state + waitForTransactionReceipt）
  const { transactionHash: txHash, setTransactionHash: setTxHash, isConfirming, isConfirmed } = useContractTx()

  // ── SDK SubscriptionManager (v0.8.0) ────────────────────────────────────
  // Replaces hand-rolled ABI calls with the SDK wrapper: correct struct decoding
  // (getPlan) and event parsing (subscribe → subscriptionId/expiresAt).
  const walletClient = useWalletClient()
  const manager = useMemo(
    () => (publicClient && walletClient.data
      ? new SubscriptionManager({ contractAddress: CONTRACT_ADDR, publicClient, walletClient: walletClient.data })
      : null),
    [publicClient, walletClient.data]
  )

  // BSC 主网订阅管理器（2026-09-17 开通）：订阅 BSC agent 时使用该实例，
  // 合约地址为 BSC 部署的 SubscriptionManager，读走 BSC public client。
  const publicClientBsc = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.bsc })
  const managerBsc = useMemo(
    () => (publicClientBsc && walletClient.data
      ? new SubscriptionManager({ contractAddress: SUBSCRIPTION_MANAGER_BSC_ADDRESS, publicClient: publicClientBsc, walletClient: walletClient.data })
      : null),
    [publicClientBsc, walletClient.data]
  )

  // Ethereum 主网订阅管理器（2026-09-17 开通）
  const publicClientEth = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.ethereum })
  const managerEth = useMemo(
    () => (publicClientEth && walletClient.data
      ? new SubscriptionManager({ contractAddress: SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS, publicClient: publicClientEth, walletClient: walletClient.data })
      : null),
    [publicClientEth, walletClient.data]
  )

  // Base 主网订阅管理器（2026-09-17 开通）
  const publicClientBase = usePublicClient({ chainId: CHAIN_ID_BY_CHAIN.base })
  const managerBase = useMemo(
    () => (publicClientBase && walletClient.data
      ? new SubscriptionManager({ contractAddress: SUBSCRIPTION_MANAGER_BASE_ADDRESS, publicClient: publicClientBase, walletClient: walletClient.data })
      : null),
    [publicClientBase, walletClient.data]
  )

  // 链 → 订阅管理器 / public client 路由（网关 chain 白名单同构）
  const managerForChain = useCallback((chain: SubscriptionChain) => {
    switch (chain) {
      case 'bsc': return managerBsc
      case 'ethereum': return managerEth
      case 'base': return managerBase
      default: return manager
    }
  }, [manager, managerBsc, managerEth, managerBase])
  const publicForChain = useCallback((chain: SubscriptionChain) => {
    switch (chain) {
      case 'bsc': return publicClientBsc
      case 'ethereum': return publicClientEth
      case 'base': return publicClientBase
      default: return publicClient
    }
  }, [publicClient, publicClientBsc, publicClientEth, publicClientBase])

  useEffect(() => { if (cancelErr) setError(cancelErr) }, [cancelErr])

  // ── 平台费率 / 计价币白名单 ───────────────────────────────────────────
  const getPlatformFeeBps = useCallback(async () => {
    if (!publicClient) return 0
    try { return Number(await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'defaultPlatformFee' })) } catch { return 0 }
  }, [publicClient])

  const isTokenWhitelisted = useCallback(async (t:`0x${string}`) => {
    if (!publicClient) return false
    try {
      // 新合约没有 tokenWhitelist 映射：白名单在 TokenPriceOracle
      const oracle = await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'priceOracle' }) as Address
      return await publicClient.readContract({ address:oracle, abi:PRICE_ORACLE_ABI, functionName:'isTokenSupported', args:[t] }) as boolean
    } catch { return false }
  }, [publicClient])

  // ── Subscribe (SDK — event-parsed subscriptionId/expiresAt) ─────────────
  // chain: 缺省默认对外链 BSC / 'bsc' / 'ethereum' / 'base'。各链使用各自部署的
  // SubscriptionManager + 对应 public client（钱包会被引导切换网络）。
  // payToken：计划的白名单稳定币地址；传非零地址时先 ERC20 approve 再订阅
  // （合约 require msg.value == 0 for ERC20 plans，订阅本身不带 value）。
  const subscribe = useCallback(async (planId:number, value?:bigint, chain: SubscriptionChain = DEFAULT_CHAIN_KEY, payToken?: string) => {
    if (!isConnected||!address) throw new Error('Wallet not connected')
    const mgr = managerForChain(chain)
    const pc = publicForChain(chain)
    if (!mgr || !pc) throw new Error('Wallet client not ready')
    const smAddress = SM_ADDRESS_BY_CHAIN[chain]
    // payToken 有三种表示：链上原生币 = ZERO_ADDRESS、网关对计划的对外表示 = 'native'、
    // 以及稳定币地址。必须先归一，否则 'native' 会被当成 ERC-20 地址去读 allowance（非法地址）。
    const normalizedToken = normalizePayToken(payToken)
    const isErc20 = normalizedToken !== 'native'
    setError(null); setIsSubbing(true)
    try {
      if (isErc20) {
        const tokenAddress = normalizedToken as Address
        const need = value ?? BigInt(0)
        const allowance = await pc.readContract({
          address: tokenAddress, abi: ERC20_ABI, functionName: 'allowance',
          args: [address, smAddress],
        }) as bigint
        if (allowance < need) {
          const approveHash = await approveAsync({
            address: tokenAddress, abi: ERC20_ABI, functionName: 'approve',
            args: [smAddress, need],
          })
          setTxHash(approveHash)
          await pc.waitForTransactionReceipt({ hash: approveHash })
        }
      }
      const result = await mgr.subscribe(planId, isErc20 ? {} : { valueWei: value })
      setTxHash(result.txHash)
      reportChannelAttribution({ subscriber: result.subscriber, agentId: result.agentId, planId })
      return result.txHash
    } catch(e) { setError(e as Error); return undefined }
    finally { setIsSubbing(false) }
  }, [isConnected,address,managerForChain,publicForChain,approveAsync,setTxHash])

  const cancelSubscription = useCallback(async (sid:number) => {
    if (!isConnected||!address) throw new Error('Wallet not connected')
    setError(null)
    try {
      const h = await cancelAsync({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'cancelSubscription', args:[BigInt(sid)] })
      setTxHash(h); return h
    } catch(e) { setError(e as Error); return undefined }
  }, [isConnected,address,cancelAsync,setTxHash])

  // ── Create plan (ERC8004SubscriptionManager 10-arg signature) ──────────
  // payToken 由调用方传入：ZERO_ADDRESS（原生币）或白名单稳定币地址
  // （如 BSC/ETH/Base 的 USDT/USDC）。非白名单 ERC20 会被合约 revert。
  // chain：目标链（默认对外链 BSC）。建计划写入对应链的 SubscriptionManager，
  // 钱包未连接该链时 wagmi 会先触发 switchChain。
  const createSubscriptionPlan = useCallback(async (
    agentId:number, name:string, desc:string, _token:string, price:bigint, period:BillingPeriod, maxUsage:number,
    chain: SubscriptionChain = DEFAULT_CHAIN_KEY
  ) => {
    if (!isConnected||!address) throw new Error('Wallet not connected')
    const billingPeriod = BILLING_PERIOD_TO_ONCHAIN[period]
    if (billingPeriod === undefined) throw new Error('Unsupported billing period')
    const payToken = (_token as Address) || ZERO_ADDRESS
    const smAddress = SM_ADDRESS_BY_CHAIN[chain]
    const chainId = CHAIN_ID_BY_CHAIN[chain] ?? CHAIN_ID_BY_CHAIN[DEFAULT_CHAIN_KEY]
    try {
      const h = await createAsync({
        address: smAddress, chainId, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'createPlan',
        args: [
          BigInt(agentId),
          name?.trim() || `Plan ${agentId}`, // 合约要求 name 非空
          desc ?? '',
          0,                                 // PlanType.Subscription
          payToken,
          price,                             // subscriptionPrice
          BigInt(0),                         // usagePrice
          billingPeriod,
          BigInt(maxUsage || 0),
          BigInt(0),                         // totalUsageLimit
        ],
      })
      setTxHash(h); return h
    } catch(e) { setError(e as Error); return undefined }
  }, [isConnected,address,createAsync,setTxHash])

  // ── Queries ─────────────────────────────────────────────────────────────
  // getPlan via SDK — correct struct (tuple components) decoding, same fix
  // already applied to SDK / Gateway indexer / MCP.
  const getPlan = useCallback(async (pid:number) => {
    if (!manager) return null
    try {
      const p = await manager.getPlan(pid)
      return {
        planId:p.planId, agentId:p.agentId, creator:p.creator,
        name:p.name, description:p.description,
        price:p.subscriptionPrice, period:p.period, active:p.active, payToken:p.payToken,
        token:p.payToken, billingPeriod:p.billingPeriod as BillingPeriod,
        maxUsage:Number(p.maxUsage), trialDays:0,
      }
    } catch { return null }
  }, [manager])

  // getAgentPlans — served by Gateway REST (chain data synced by the indexer),
  // instead of the previous stub that always returned []. chain 参数透传给网关
  // （同一 agent ID 在多条链上可能同时存在，必须显式带 chain）。
  const getAgentPlans = useCallback(async (aid:number, chain: string = '') => {
    const base = GATEWAY_URL
    try {
      const qs = chain ? `?chain=${encodeURIComponent(chain)}` : ''
      const res = await fetch(`${base}/api/v1/agents/${aid}${qs}`)
      if (!res.ok) { setPlans([]); return [] }
      const data = await res.json()
      const list: SubscriptionPlan[] = (data.subscriptionPlans || []).map((p: any) => ({
        planId: Number(p.planId),
        agentId: aid,
        creator: p.creator,
        name: p.name ?? undefined,
        description: p.description ?? undefined,
        price: typeof p.price === 'string' ? BigInt(p.price) : BigInt(p.price || 0),
        period: p.period,
        active: p.isActive,
        payToken: p.payToken,
        trialDays: p.trialDays,
      }))
      setPlans(list)
      return list
    } catch { setPlans([]); return [] }
  }, [])
  // getAgentSubscriptionStats — served by Gateway REST, aggregated from the
  // chain_subscriptions table the indexer maintains (the v2 contract has no
  // "subscriptions by agent" on-chain view, so events are the only source).
  const getAgentSubscriptionStats = useCallback(async (aid:number, chain: string = '') => {
    lastAgentQuery.current = { agentId: aid, chain }
    const base = GATEWAY_URL
    try {
      const qs = chain ? `?chain=${encodeURIComponent(chain)}` : ''
      const res = await fetch(`${base}/api/v1/agents/${aid}/stats${qs}`)
      if (!res.ok) { setStats(null); return null }
      const d = await res.json()
      const s: SubscriptionStats = {
        totalSubscriptions: BigInt(d.totalSubscriptions ?? 0),
        activeSubscriptions: BigInt(d.activeSubscriptions ?? 0),
        totalRevenue: BigInt(d.totalRevenue ?? 0),
        monthlyRecurringRevenue: BigInt(d.monthlyRecurringRevenue ?? 0),
      }
      setStats(s)
      return s
    } catch { setStats(null); return null }
  }, [])

  // 订阅结构体不含计费周期，需回读计划（读失败不影响其余字段）。
  const readPeriod = useCallback(async (planId:number): Promise<string> => {
    if (!publicClient || planId <= 0) return ''
    try {
      const plan = await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'getPlan', args:[BigInt(planId)] })
      return BILLING_PERIOD_NAMES[Number(plan.billingPeriod)] ?? ''
    } catch { return '' }
  }, [publicClient])

  const getSubscription = useCallback(async (sid:number) => {
    if (!publicClient||!address) return null
    try {
      const r = await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'getSubscription', args:[BigInt(sid)] })
      const period = await readPeriod(Number(r.planId))
      return {
        subscriptionId:Number(r.subscriptionId), planId:Number(r.planId), agentId:Number(r.agentId),
        subscriber:r.subscriber, status:Number(r.status),
        startDate:Number(r.startDate), nextBillingDate:Number(r.nextBillingDate), endDate:Number(r.endDate),
        // v1 调用方仍用 startedAt/expiresAt
        startedAt:Number(r.startDate), expiresAt:Number(r.nextBillingDate),
        period, totalPaid:r.totalPaid, createdAt:Number(r.createdAt),
      }
    } catch { return null }
  }, [publicClient,address,readPeriod])

  const getSubscriptionDetail = useCallback(async (sid:number) => {
    if (!publicClient) return null
    try {
      const r = await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'getSubscription', args:[BigInt(sid)] })
      return {
        subscriptionId:Number(r.subscriptionId), planId:Number(r.planId), subscriber:r.subscriber, agentId:Number(r.agentId),
        status:Number(r.status), planType:Number(r.planType),
        startedAt:Number(r.startDate), nextBillingDate:Number(r.nextBillingDate), endDate:Number(r.endDate),
        period:await readPeriod(Number(r.planId)), payToken:r.paymentToken, amountPaid:r.totalPaid,
        currentPeriodUsage:Number(r.currentPeriodUsage), totalUsage:Number(r.totalUsage), remainingUsage:Number(r.remainingUsage),
        lastPaymentDate:Number(r.lastPaymentDate),
      }
    } catch { return null }
  }, [publicClient,readPeriod])

  const getUserSubscriptions = useCallback(async () => {
    if (!publicClient||!address) return []
    try {
      // getUserSubscriptions 直接返回订阅结构体数组（无需求逐条再查详情）
      const rows = await publicClient.readContract({ address:CONTRACT_ADDR, abi:SUBSCRIPTION_MANAGER_ABI, functionName:'getUserSubscriptions', args:[address] })
      const dets: Subscription[] = []
      for (const d of rows) {
        dets.push({
          subscriptionId:Number(d.subscriptionId), planId:Number(d.planId), agentId:Number(d.agentId),
          subscriber:d.subscriber, status:Number(d.status),
          startDate:Number(d.startDate), nextBillingDate:Number(d.nextBillingDate), endDate:Number(d.endDate),
          startedAt:Number(d.startDate), expiresAt:Number(d.nextBillingDate),
          period:await readPeriod(Number(d.planId)),
          totalPaid:d.totalPaid, createdAt:Number(d.createdAt),
        })
      }
      setSubs(dets); return dets
    } catch { return [] }
  }, [publicClient,address,readPeriod])

  const isSubscriptionActive = useCallback(async (sid:number) => {
    const d = await getSubscriptionDetail(sid)
    if (!d) return false
    // 新枚举：0 = Active（旧版 1 = Active 已失效）
    if (d.status !== SubscriptionStatus.Active) return false
    if (d.planType === 1) return true // 用量型无到期概念
    return d.nextBillingDate + GRACE_PERIOD_SECONDS > Math.floor(Date.now() / 1000)
  }, [getSubscriptionDetail])

  // 重新拉取本 hook 对外暴露的全部订阅数据：用户订阅列表，以及最近一次查询过的
  // agent 计划 / 订阅统计（无查询上下文则跳过，避免凭空发请求）。
  const refetchData = useCallback(async () => {
    const last = lastAgentQuery.current
    await Promise.all([
      getUserSubscriptions(),
      last ? getAgentPlans(last.agentId, last.chain) : Promise.resolve([]),
      last ? getAgentSubscriptionStats(last.agentId, last.chain) : Promise.resolve(null),
    ])
  }, [getUserSubscriptions, getAgentPlans, getAgentSubscriptionStats])
  const resetState = useCallback(() => { setError(null); setTxHash(undefined) }, [setTxHash])

  return {
    createSubscriptionPlan,
    getPlan, getAgentPlans, getAgentSubscriptionStats,
    subscribe, cancelSubscription,
    getSubscription, getUserSubscriptions, isSubscriptionActive,
    getSubscriptionDetail, getPlatformFeeBps, isTokenWhitelisted,
    userSubscriptions: subs, agentPlans: plans,
    subscriptionStats: stats,
    isCreatingPlan: isCreating,
    isSubscribing: isSubbing,
    isCancellingSubscription: isCanceling,
    isLoading: isSubbing||isCanceling||isCreating,
    error, transactionHash: txHash, isConfirming, isConfirmed,
    refetchData, resetState,
  }
}
