// ---------------------------------------------------------------------------
// Actora — 链上合约地址（兼容层）
// ---------------------------------------------------------------------------
// 链 key / chainId / explorer / 稳定币表已迁入 `lib/chains.ts`（事实源）。
// 本文件仅保留：
//   1) 旧导出名的 re-export（一个发布周期后删除）；
//   2) 计价币解析等支付语义工具；
//   3) deprecated 的 `parseSubscriptionChain`（新代码请用 `parseChainParam`）。
// ---------------------------------------------------------------------------

import {
  CANONICAL_REPUTATION_REGISTRY_ADDRESS,
  CHAIN_CONTRACTS,
  DEFAULT_CHAIN_KEY,
  NATIVE_SYMBOL,
  PAY_TOKEN_META,
  ZERO_ADDRESS,
  getExplorerTxUrl as explorerTxUrl,
  parseChainParam,
  type PayTokenMeta,
  type PublicChainKey,
  type SubscriptionChainKey,
} from './chains'

export {
  CANONICAL_IDENTITY_REGISTRY_BSC_ADDRESS,
  CANONICAL_REPUTATION_REGISTRY_ADDRESS,
  CHAIN_CONTRACTS,
  CHAIN_ID_BY_CHAIN,
  DEFAULT_CHAIN_KEY,
  EXPLORER_URL_BY_CHAIN,
  IDENTITY_REGISTRY_ADDRESS,
  NATIVE_SYMBOL,
  PAY_TOKEN_META,
  PUBLIC_CHAINS,
  SUBSCRIPTION_MANAGER_ADDRESS,
  SUBSCRIPTION_MANAGER_BASE_ADDRESS,
  SUBSCRIPTION_MANAGER_BSC_ADDRESS,
  SUBSCRIPTION_MANAGER_ETHEREUM_ADDRESS,
  ZERO_ADDRESS,
  publicChainFromChainId,
  type PayTokenMeta,
  type PublicChainKey,
  type SubscriptionChainKey,
} from './chains'

/** 取指定链的 canonical ReputationRegistry（三链同址，保留按链取值以统一调用口径）。 */
export function canonicalReputationRegistryFor(_chain: string | null | undefined): `0x${string}` {
  return CANONICAL_REPUTATION_REGISTRY_ADDRESS
}

/** 链 → canonical IdentityRegistry（agentWallet 重绑目标；未知链回退默认链）。 */
export function canonicalIdentityRegistryFor(chain: string | null | undefined): `0x${string}` {
  return CHAIN_CONTRACTS[parseSubscriptionChain(chain)].identityRegistry
}

/** 交易哈希 → 对应链区块浏览器 URL（展示用途；未知链回退默认链）。 */
export function getExplorerTxUrl(chain: string, hash: string): string {
  return explorerTxUrl(parseSubscriptionChain(chain), hash)
}

/**
 * @deprecated 静默回退默认链，违反「非法链不猜测」约束（设计文档 I3）。
 * 新代码请用 `parseChainParam`（非法返回 null）或 `requirePublicChain`（抛错）。
 * 兼容期内仅供历史 URL / 展示型工具使用。
 */
export function parseSubscriptionChain(
  v: unknown,
  fallback: SubscriptionChainKey = DEFAULT_CHAIN_KEY,
): SubscriptionChainKey {
  return parseChainParam(v) ?? fallback
}

/** 根据 payToken 地址 + 链解析符号与精度（返回 null 表示原生币） */
function resolvePayToken(payToken: string, chain: PublicChainKey): PayTokenMeta | null {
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
    return { address: ZERO_ADDRESS, symbol: NATIVE_SYMBOL[key] ?? 'BNB', decimals: 18 }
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

// AA（ERC-4337）相关常量已于 2026-11-08 随智能账户下线一并移除：
// 平台不再托管订阅费（escrow）、不再走 relay 代付，也不再在浏览器侧构造 UserOp。
