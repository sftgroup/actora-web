// ---------------------------------------------------------------------------
// Actora — 链上合约地址唯一来源（前端）
// ---------------------------------------------------------------------------
// 集中管理前端使用的 OxaChain（链 ID 19505）合约地址。默认值与
// gateway/src/config.ts 的 *OxaChain 部署值对齐；每项均支持 NEXT_PUBLIC_* env
// 覆盖（本地测试 / 换链）。禁止在各组件/hook 中另行硬编码合约地址。
// ---------------------------------------------------------------------------

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as `0x${string}`

/** A2AProtocolRegistry（对齐 gateway a2aProtocolOxaChain） */
export const A2A_PROTOCOL_ADDRESS =
  (process.env.NEXT_PUBLIC_A2A_PROTOCOL_ADDRESS || '0x7F42a7dC4A0F3C107664C3750bE1B5B6fa6BEb86') as `0x${string}`

/** SubscriptionManager（对齐 gateway subscriptionManagerOxaChain） */
export const SUBSCRIPTION_MANAGER_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ADDRESS || '0x019AC9d945467478Dd371CDbD70cb2f325800E6B') as `0x${string}`

/** BSC 主网 SubscriptionManager（对齐 gateway subscriptionManagerBsc，2026-09-17 部署） */
export const SUBSCRIPTION_MANAGER_BSC_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_BSC_ADDRESS || '0x6f18Aa693e5062Ef98bBA5A865F225f2e652DF6b') as `0x${string}`

/** Ethereum 主网 SubscriptionManager（对齐 gateway subscriptionManagerEthereum，2026-09-17 部署） */
export const SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS || '0x7b4002a416E9c0cA68d7dEDc6c734CFab4D396FE') as `0x${string}`

/** Base 主网 SubscriptionManager（对齐 gateway subscriptionManagerBase，2026-09-17 部署） */
export const SUBSCRIPTION_MANAGER_BASE_ADDRESS =
  (process.env.NEXT_PUBLIC_SUBSCRIPTION_MANAGER_BASE_ADDRESS || '0x0f129e8C31Dd7642cd7e852fBf682fCb75104b29') as `0x${string}`

/** IdentityRegistry — OxaChain（对齐 gateway identityRegistryOxaChain） */
export const IDENTITY_REGISTRY_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ADDRESS || '0xbf5F9db266c8c97E3334466C88597Eb758AfE212') as `0x${string}`

/** BSC 主网 IdentityRegistry（对齐 gateway identityRegistryBsc，2026-09-17 部署） */
export const IDENTITY_REGISTRY_BSC_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_BSC_ADDRESS || '0xeF96D883e1082E3e102d925c8190A13EEC1ffF33') as `0x${string}`

/** Ethereum 主网 IdentityRegistry（对齐 gateway identityRegistryEthereum，2026-09-17 部署） */
export const IDENTITY_REGISTRY_ETHEREUM_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ETHEREUM_ADDRESS || '0xb38BC382aA438F8B4f0BFA902041330Bc14DD02e') as `0x${string}`

/** Base 主网 IdentityRegistry（对齐 gateway identityRegistryBase，2026-09-17 部署） */
export const IDENTITY_REGISTRY_BASE_ADDRESS =
  (process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_BASE_ADDRESS || '0x37f3919D64d648ddF70747e159fd9A1c6890CA3b') as `0x${string}`

/** 链 → 核心合约地址映射（订阅管理器 + IdentityRegistry），与网关 chain-config 同构 */
export interface ChainContracts { subscriptionManager: `0x${string}`; identityRegistry: `0x${string}` }

export const CHAIN_CONTRACTS: Record<string, ChainContracts> = {
  oxachain: { subscriptionManager: SUBSCRIPTION_MANAGER_ADDRESS, identityRegistry: IDENTITY_REGISTRY_ADDRESS },
  bsc: { subscriptionManager: SUBSCRIPTION_MANAGER_BSC_ADDRESS, identityRegistry: IDENTITY_REGISTRY_BSC_ADDRESS },
  ethereum: { subscriptionManager: SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS, identityRegistry: IDENTITY_REGISTRY_ETHEREUM_ADDRESS },
  base: { subscriptionManager: SUBSCRIPTION_MANAGER_BASE_ADDRESS, identityRegistry: IDENTITY_REGISTRY_BASE_ADDRESS },
}

/** 链 → chainId（钱包切换网络） */
export const CHAIN_ID_BY_CHAIN = {
  oxachain: 19505,
  bsc: 56,
  ethereum: 1,
  base: 8453,
} as const

/** 链 → 区块浏览器 base URL（唯一来源；wagmi chain 配置的 blockExplorers 由其派生） */
export const EXPLORER_URL_BY_CHAIN: Record<string, string> = {
  oxachain: 'https://explorer-oxa.0xainet.top',
  bsc: 'https://bscscan.com',
  ethereum: 'https://etherscan.io',
  base: 'https://basescan.org',
}

/** 交易哈希 → 对应链区块浏览器 URL（未知链回退 oxachain）。 */
export function getExplorerTxUrl(chain: string, hash: string): string {
  return `${EXPLORER_URL_BY_CHAIN[parseSubscriptionChain(chain)]}/tx/${hash}`
}

/** 订阅链白名单（与网关 chain 白名单同构） */
export const SUBSCRIPTION_CHAINS = ['oxachain', 'bsc', 'ethereum', 'base'] as const
export type SubscriptionChainKey = (typeof SUBSCRIPTION_CHAINS)[number]

/**
 * 对外市场可见链：OxaChain 是平台内部测试网（gas 币 OXA 不对外发放），
 * 前端不得把它作为可选网络展示给用户 —— 用户发布/订阅一律走自己钱包所在的
 * BSC / Ethereum / Base。数组顺序即 UI 展示顺序，也是默认链的推导来源。
 */
export const PUBLIC_CHAINS = ['bsc', 'ethereum', 'base'] as const

/** 钱包未连接、或处于不受支持网络（如 OxaChain）时的默认链。 */
export const DEFAULT_CHAIN_KEY: SubscriptionChainKey = PUBLIC_CHAINS[0]

/**
 * 钱包 chainId → 对外市场链 key。非对外链（含 OxaChain 19505、未连接）返回 null，
 * 调用方必须显式提示用户切链，而不是悄悄回退到某条链上发交易。
 */
export function publicChainFromChainId(chainId: number | undefined): SubscriptionChainKey | null {
  if (!chainId) return null
  return PUBLIC_CHAINS.find(c => CHAIN_ID_BY_CHAIN[c] === chainId) ?? null
}

/** 解析订阅链（来自 URL 等不可信输入）；未知值回退默认链（BSC），与「用户链为准」一致 */
export function parseSubscriptionChain(v: unknown, fallback: SubscriptionChainKey = DEFAULT_CHAIN_KEY): SubscriptionChainKey {
  const s = String(v ?? '').toLowerCase()
  return (SUBSCRIPTION_CHAINS as readonly string[]).includes(s) ? (s as SubscriptionChainKey) : fallback
}

/**
 * 各链白名单稳定币（USDT/USDC）。地址与链上 setTokenWhitelist 登记一致，
 * 用于订阅时 approve + 价格展示。Base USDT 为官方桥接版本（6 decimals）。
 */
export interface PayTokenMeta { address: `0x${string}`; symbol: string; decimals: number }

export const PAY_TOKEN_META: Record<string, Record<string, PayTokenMeta>> = {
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
  oxachain: 'OXA',
  bsc: 'BNB',
  ethereum: 'ETH',
  base: 'ETH',
}

/** 根据 payToken 地址 + 链解析符号与精度（返回 null 表示原生币） */
export function resolvePayToken(payToken: string, chain: string): PayTokenMeta | null {
  if (!payToken || payToken === ZERO_ADDRESS) return null
  const tokens = PAY_TOKEN_META[chain] || {}
  for (const meta of Object.values(tokens)) {
    if (meta.address.toLowerCase() === payToken.toLowerCase()) return meta
  }
  return null
}

/**
 * 计价币种展示元数据：`payToken` 为空 / ZERO_ADDRESS / 'native'（网关对计划的对外表示）
 * 时返回该链原生币，否则在该链白名单稳定币里按地址解析。
 * 未识别的地址返回 null —— 绝不按原生币精度硬猜（那会把 6 位 USDC 显示成 0.0000）。
 */
export function resolvePayTokenMeta(
  payToken: string | null | undefined,
  chain: string,
): PayTokenMeta | null {
  const t = String(payToken ?? '')
  const key = parseSubscriptionChain(chain)
  if (!t || t.toLowerCase() === ZERO_ADDRESS || t.toLowerCase() === 'native') {
    return { address: ZERO_ADDRESS, symbol: NATIVE_SYMBOL[key] ?? 'OXA', decimals: 18 }
  }
  return resolvePayToken(t, key)
}

/**
 * 归一化计价币表示，供「按 (period, price, payToken) 反查计划」做等值比较。
 * 同一种币在两侧的表示不同，必须先归一才能比：
 *   - 链上订阅读出的原生币 = `ZERO_ADDRESS`；网关对计划的对外表示 = 字面量 `'native'`
 *     （见 gateway/src/routes/agents.ts 的 `payToken` 归一）；
 *   - 地址大小写不保证一致。
 * ⇒ 空 / `ZERO_ADDRESS` / `'native'` 统一成 `'native'`，其余地址转小写。
 */
export function normalizePayToken(payToken: string | null | undefined): string {
  const t = String(payToken ?? '').toLowerCase()
  return !t || t === ZERO_ADDRESS || t === 'native' ? 'native' : t
}

/** InfraXEscrow — 订阅费托管金库（对齐 gateway aaEscrowAddress） */
export const AA_ESCROW_ADDRESS =
  (process.env.NEXT_PUBLIC_AA_ESCROW_ADDRESS || '0x8bf8ffee86f1d4a160f0953eb13bedcbf99eaf9e') as `0x${string}`

/** ERC-4337 EntryPoint v0.7（对齐 gateway aaEntryPointOxaChain） */
export const AA_ENTRYPOINT_V07 =
  (process.env.NEXT_PUBLIC_AA_ENTRYPOINT_V07 || '0x97e4cddcffeaf4580bc6315fee512f2b2d82798a') as `0x${string}`

/** relay A-10 服务费预扣 ~0.00246 OXA/次（结算按实际退差，2026-08-19 生产实证） */
export const AA_RELAY_SERVICE_FEE_WEI = BigInt('2460000000000000')
