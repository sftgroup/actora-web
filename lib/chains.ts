// ---------------------------------------------------------------------------
// Actora — 前端链注册表（唯一事实源）
// ---------------------------------------------------------------------------
// 链 key / chainId / 展示名 / 原生币 / 区块浏览器全部来自 `@actora/sdk/chains`；
// 这里只做两件前端专属的事：
//   1) 合并 NEXT_PUBLIC_* 的合约地址与 RPC；
//   2) 派生 wagmi 链对象、稳定币表与严格解析工具。
//
// 禁止在组件 / hook 里另行硬编码链 key、chainId 或合约地址。
// 详见 docs/WALLET_AUTH_AND_CHAIN_DESIGN.md §4.1。
// ---------------------------------------------------------------------------

import {
  CHAIN_DEFS,
  CHAIN_ID_BY_KEY,
  DEFAULT_CHAIN_KEY as SDK_DEFAULT_CHAIN_KEY,
  PUBLIC_CHAIN_KEYS,
  type ChainDef,
  type ChainKey,
} from '@actora/sdk/chains'

/** 生产对外链（不含测试网）。 */
export type PublicChainKey = Exclude<ChainKey, 'sepolia'>

/** 兼容期别名：订阅 / 市场业务链。新代码请用 PublicChainKey。 */
export type SubscriptionChainKey = PublicChainKey

/** 对外市场可见链 —— 顺序即 UI 展示顺序。 */
export const PUBLIC_CHAINS: readonly PublicChainKey[] = PUBLIC_CHAIN_KEYS as readonly PublicChainKey[]

/** 钱包未连接、或处于不受支持网络时的默认链（仅展示用，写操作必须显式指定链）。 */
export const DEFAULT_CHAIN_KEY: PublicChainKey = SDK_DEFAULT_CHAIN_KEY as PublicChainKey

/** 链 → chainId（来自链注册表，不在此处重复写数字）。 */
export const CHAIN_ID_BY_CHAIN: Record<PublicChainKey, number> = {
  bsc: CHAIN_ID_BY_KEY.bsc,
  ethereum: CHAIN_ID_BY_KEY.ethereum,
  base: CHAIN_ID_BY_KEY.base,
}

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as `0x${string}`

// ── 合约地址（每项均支持 NEXT_PUBLIC_* 覆盖；默认值与网关配置对齐）──────────

/** SubscriptionManager（缺省 BSC 部署；对齐 gateway subscriptionManagerBsc，2026-10-24 换代） */
export const SUBSCRIPTION_MANAGER_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ADDRESS || '0x5a36150C5865B4dA16218724a1c5668561E4d981') as `0x${string}`

export const SUBSCRIPTION_MANAGER_BSC_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_BSC_ADDRESS || '0x5a36150C5865B4dA16218724a1c5668561E4d981') as `0x${string}`

export const SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS || '0xF3D14ac4D51BC4B7354838af3137248476D540BD') as `0x${string}`

export const SUBSCRIPTION_MANAGER_BASE_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_BASE_ADDRESS || '0x41A42cDe1bd7AA39a9beB3745Ae08f50e8656B36') as `0x${string}`

/** IdentityRegistry（缺省 BSC 部署；2026-10-24 起三链统一 canonical 单例） */
export const IDENTITY_REGISTRY_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

const IDENTITY_REGISTRY_BSC_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_BSC_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

const IDENTITY_REGISTRY_ETHEREUM_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ETHEREUM_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

const IDENTITY_REGISTRY_BASE_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_BASE_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

/**
 * 官方 ERC-8004 canonical IdentityRegistry —— 三链同址（官方 2026 部署）。
 * 保留给 `setAgentWallet`（EIP-712 重绑）等需要「确保是 canonical」的调用点。
 */
export const CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS =
  (process.env.NEXT_PUBLIC_CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

const CANONICAL_IDENTITY_REGISTRY_ETHEREUM_ADDRESS =
  (process.env.NEXT_PUBLIC_CANONICAL_IDENTITY_REGISTRY_ETHEREUM_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

const CANONICAL_IDENTITY_REGISTRY_BASE_ADDRESS =
  (process.env.NEXT_PUBLIC_CANONICAL_IDENTITY_REGISTRY_BASE_ADDRESS || '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432') as `0x${string}`

/**
 * 官方 ERC-8004 canonical ReputationRegistry —— 三链同址（官方 2026 部署）。
 * 写评价（giveFeedback）直连该地址；读侧统一走网关 reputation-lens。
 */
export const CANONICAL_REPUTATION_REGISTRY_ADDRESS =
  (process.env.NEXT_PUBLIC_CANONICAL_REPUTATION_REGISTRY_ADDRESS || '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63') as `0x${string}`

// ── RPC ─────────────────────────────────────────────────────────────────────

const RPC_URL_BY_CHAIN: Record<PublicChainKey, string> = {
  bsc: process.env.NEXT_PUBLIC_BSC_RPC_URL || 'https://bsc-rpc.publicnode.com',
  ethereum: process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL || 'https://actora.codes/rpc/ethereum',
  base: process.env.NEXT_PUBLIC_BASE_RPC_URL || 'https://actora.codes/rpc/base',
}

// ── 稳定币 ──────────────────────────────────────────────────────────────────

export interface PayTokenMeta { address: `0x${string}`; symbol: string; decimals: number }

/**
 * 各链白名单稳定币（USDT/USDC）。地址与链上 setTokenWhitelist 登记一致，
 * 用于订阅时 approve + 价格展示。Base USDT 为官方桥接版本（6 decimals）。
 */
export const PAY_TOKEN_META: Record<string, Record<'usdt' | 'usdc', PayTokenMeta>> = {
  bsc: {
    usdt: { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', decimals: 18 },
    usdc: { address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', symbol: 'USDC', decimals: 18 },
  },
  ethereum: {
    usdt: { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', decimals: 6 },
    usdc: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', decimals: 6 },
  },
  base: {
    usdt: { address: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', symbol: 'USDT', decimals: 6 },
    usdc: { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', decimals: 6 },
  },
}

/** 原生币符号（价格展示） */
export const NATIVE_SYMBOL: Record<string, string> = {
  bsc: CHAIN_DEFS.bsc.nativeSymbol,
  ethereum: CHAIN_DEFS.ethereum.nativeSymbol,
  base: CHAIN_DEFS.base.nativeSymbol,
}

/** 链 → 区块浏览器 base URL（唯一来源；wagmi 链配置的 blockExplorers 由其派生） */
export const EXPLORER_URL_BY_CHAIN: Record<string, string> = {
  bsc: CHAIN_DEFS.bsc.explorerUrl,
  ethereum: CHAIN_DEFS.ethereum.explorerUrl,
  base: CHAIN_DEFS.base.explorerUrl,
}

// ── 链元数据 ────────────────────────────────────────────────────────────────

/** 链 → 核心合约地址映射（订阅管理器 + IdentityRegistry），与网关 chain-config 同构 */
export interface ChainContracts {
  subscriptionManager: `0x${string}`
  identityRegistry: `0x${string}`
}

export interface ChainMeta extends ChainDef {
  rpcUrl: string
  contracts: ChainContracts
  tokens: Record<'usdt' | 'usdc', PayTokenMeta>
}

/** 前端唯一链元数据表：链定义（SDK）+ 地址 / RPC / 稳定币（env）。 */
export const CHAINS: Record<PublicChainKey, ChainMeta> = {
  bsc: {
    ...CHAIN_DEFS.bsc,
    rpcUrl: RPC_URL_BY_CHAIN.bsc,
    contracts: {
      subscriptionManager: SUBSCRIPTION_MANAGER_BSC_ADDRESS,
      identityRegistry: IDENTITY_REGISTRY_BSC_ADDRESS,
    },
    tokens: PAY_TOKEN_META.bsc,
  },
  ethereum: {
    ...CHAIN_DEFS.ethereum,
    rpcUrl: RPC_URL_BY_CHAIN.ethereum,
    contracts: {
      subscriptionManager: SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS,
      identityRegistry: IDENTITY_REGISTRY_ETHEREUM_ADDRESS,
    },
    tokens: PAY_TOKEN_META.ethereum,
  },
  base: {
    ...CHAIN_DEFS.base,
    rpcUrl: RPC_URL_BY_CHAIN.base,
    contracts: {
      subscriptionManager: SUBSCRIPTION_MANAGER_BASE_ADDRESS,
      identityRegistry: IDENTITY_REGISTRY_BASE_ADDRESS,
    },
    tokens: PAY_TOKEN_META.base,
  },
}

/** 链 → 核心合约地址（兼容旧调用点）。 */
export const CHAIN_CONTRACTS: Record<PublicChainKey, ChainContracts> = {
  bsc: CHAINS.bsc.contracts,
  ethereum: CHAINS.ethereum.contracts,
  base: CHAINS.base.contracts,
}

// ── wagmi 链对象（由注册表派生，替代手写三份链配置）────────────────────────

function toWagmiChain(key: PublicChainKey) {
  const meta = CHAINS[key]
  return {
    id: meta.chainId,
    name: meta.label,
    network: key,
    nativeCurrency: {
      decimals: 18,
      name: meta.nativeSymbol,
      symbol: meta.nativeSymbol,
    },
    rpcUrls: {
      public: { http: [meta.rpcUrl] },
      default: { http: [meta.rpcUrl] },
    },
    blockExplorers: {
      default: { name: meta.label, url: meta.explorerUrl },
    },
  }
}

export const bscChain = toWagmiChain('bsc')
export const ethereumChain = toWagmiChain('ethereum')
export const baseChain = toWagmiChain('base')

/** 前端支持的钱包链 —— 顺序即 UI 顺序。 */
export const supportedChains = [bscChain, ethereumChain, baseChain] as const

/** 钱包未连接或处于不受支持网络时的默认链。 */
export const DEFAULT_CHAIN = bscChain

// ── 解析工具 ────────────────────────────────────────────────────────────────

/**
 * 严格解析链参数（来自 URL 等不可信输入）：非法值返回 null，绝不回退默认链。
 * 页面拿到 null 应展示「无效链参数」并且不发起任何读写请求。
 */
export function parseChainParam(v: unknown): PublicChainKey | null {
  const s = String(v ?? '').trim().toLowerCase()
  return (PUBLIC_CHAINS as readonly string[]).includes(s) ? (s as PublicChainKey) : null
}

export function isPublicChainKey(v: unknown): v is PublicChainKey {
  return parseChainParam(v) !== null
}

/** 严格解析并要求必须有值；缺失 / 非法都会抛 CHAIN_REQUIRED（写操作入口使用）。 */
export function requirePublicChain(v: unknown): PublicChainKey {
  const key = parseChainParam(v)
  if (!key) throw new Error(`CHAIN_REQUIRED: unsupported chain "${String(v)}"`)
  return key
}

/**
 * 钱包 chainId → 对外市场链 key。不受支持的链（未连接）返回 null，
 * 调用方必须显式提示用户切链，而不是悄悄回退到某条链上发交易。
 */
export function publicChainFromChainId(chainId: number | undefined): PublicChainKey | null {
  if (!chainId) return null
  return PUBLIC_CHAINS.find(c => CHAIN_ID_BY_CHAIN[c] === chainId) ?? null
}

/** 交易哈希 → 对应链区块浏览器 URL。 */
export function getExplorerTxUrl(chain: PublicChainKey, hash: string): string {
  return `${EXPLORER_URL_BY_CHAIN[chain]}/tx/${hash}`
}
