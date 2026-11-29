// ---------------------------------------------------------------------------
// Gateway JWT 本地缓存（按钱包地址）
// ---------------------------------------------------------------------------
// 存储格式升级为「信封」：{ v: 1, token, address, exp }（exp 为毫秒时间戳）。
// exp 由网关 verify 返回的 expires_in 推导（预留 30s 刷新窗口），挂载时可直接
// 恢复会话，不必每次多打一次 /tenant/me 探测。
//
// 兼容：旧版本按 c/user/partner 分桶、且存的是裸 JWT 字符串。读到裸字符串时
// 按 legacy 处理（exp = now + 60s），首次 /tenant/me 校验成功后再回写为信封。
// ---------------------------------------------------------------------------

/** 信封版本号；读到其它版本按无效处理。 */
const VERSION = 1
/** 旧格式（裸字符串）的短有效期：只用于「先恢复、后校验」的一次性窗口。 */
const LEGACY_TTL_MS = 60_000
/** verify 返回的 expires_in 预留 30s，避免临界点上的 401。 */
const EXPIRY_SKEW_MS = 30_000

export interface StoredGatewayToken {
  token: string
  /** 毫秒时间戳 */
  exp: number
  /** 来自旧版裸字符串：需要一次服务端校验才能确认可用 */
  legacy: boolean
}

interface TokenEnvelope {
  v: typeof VERSION
  token: string
  address: string
  exp: number
}

export function gatewayTokenKey(address: string): string {
  return `actora_gateway_token_${address.toLowerCase()}`
}

/** 旧版分桶 key（c = C 端 / user / partner），只读用于迁移。 */
const legacyKeys = (addr: string) => {
  const a = addr.toLowerCase()
  return [
    `actora_gateway_token_c_${a}`,
    `actora_gateway_token_user_${a}`,
    `actora_gateway_token_partner_${a}`,
  ]
}

/** 解析单条原始字符串：信封 → 结构化；裸 JWT → legacy 短有效期。 */
function parseStored(raw: string): StoredGatewayToken | null {
  if (!raw.trim().startsWith('{')) {
    return { token: raw, exp: Date.now() + LEGACY_TTL_MS, legacy: true }
  }
  try {
    const env = JSON.parse(raw) as Partial<TokenEnvelope> | null
    if (env && env.v === VERSION && typeof env.token === 'string' && typeof env.exp === 'number') {
      return { token: env.token, exp: env.exp, legacy: false }
    }
  } catch {
    /* 损坏的信封按无 token 处理 */
  }
  return null
}

/** 读取当前地址的 token（含旧 key 回退）。 */
export function getGatewayToken(address: string): StoredGatewayToken | null {
  try {
    const current = window.localStorage.getItem(gatewayTokenKey(address))
    if (current) return parseStored(current)
    for (const key of legacyKeys(address)) {
      const legacy = window.localStorage.getItem(key)
      if (legacy) return parseStored(legacy)
    }
  } catch {
    /* 隐私模式 / 配额满：退化为本次会话重新签名 */
  }
  return null
}

/**
 * 写入 token 信封并清理旧分桶 key。
 * `expiresInSec` 缺省时按 legacy 短有效期写入（用于旧 token 校验通过后的回写）。
 */
export function setGatewayToken(address: string, token: string, expiresInSec?: number) {
  const ttlMs = expiresInSec && expiresInSec > 0
    ? Math.max(expiresInSec * 1000 - EXPIRY_SKEW_MS, 0)
    : LEGACY_TTL_MS
  const envelope: TokenEnvelope = {
    v: VERSION,
    token,
    address: address.toLowerCase(),
    exp: Date.now() + ttlMs,
  }
  try {
    window.localStorage.setItem(gatewayTokenKey(address), JSON.stringify(envelope))
    for (const key of legacyKeys(address)) window.localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}
