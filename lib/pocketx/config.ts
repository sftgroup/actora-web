// ---------------------------------------------------------------------------
// Actora — 白标钱包配置
// ---------------------------------------------------------------------------
// P1（2026-09-19）：AA 运行时端点（RPC / bundler）已与 PocketX 域名脱钩，走 Actora
// 自有入口。MPC 服务仍为 PocketX（P0 待迁移，见 docs/PROGRESS.md）。
// 浏览器端读 NEXT_PUBLIC_*（构建期注入），缺省即指向生产入口。
// ---------------------------------------------------------------------------

/** MPC 服务基址（email+code 注册/恢复/签名）。P0 待迁至 Actora 自有入口。 */
export const MPC_SERVICE_URL =
  process.env.NEXT_PUBLIC_MPC_SERVICE_URL || 'http://localhost:6003'

/**
 * OxaChain RPC（读链 / 智能账户地址预测）。
 * 注意：**不复用** `NEXT_PUBLIC_OXACHAIN_RPC_URL` —— 该变量是 dapp（wagmi）的通用
 * RPC，生产 `.env.production` 指向已失效的 `rpc-oxa.0xainet.top`（公网不提供
 * JSON-RPC）；此处独立命名，缺省即指向可用入口 `explorer-oxa…/rpc/`（同一节点）。
 */
export const OXACHAIN_RPC_URL =
  process.env.NEXT_PUBLIC_AA_RPC_URL || 'https://explorer-oxa.0xainet.top/rpc/'

/**
 * OxaChain Bundler（UserOp 广播）。
 * 生产：Actora 自有 HTTPS 入口 `https://actora.codes/bundler` → InfraX Alto(43.156.78.59:4338)。
 */
export const OXACHAIN_BUNDLER_URL =
  process.env.NEXT_PUBLIC_AA_BUNDLER_URL || 'https://actora.codes/bundler'

/** PocketX 会话本地持久化 key（存 email + MPC owner EOA 地址，不存任何密钥） */
export const POCKETX_SESSION_KEY = 'pocketx:session'
