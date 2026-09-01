// ---------------------------------------------------------------------------
// AgentX — PocketX 白标钱包配置
// ---------------------------------------------------------------------------
// MPC 服务地址唯一来源：浏览器端读 NEXT_PUBLIC_MPC_SERVICE_URL，缺省指向本地
// MPC dev server（pocketx-wallet/packages/mpc-server，端口 6003）。
// ---------------------------------------------------------------------------

/** MPC 服务基址（email+code 注册/恢复/签名）。生产部署时通过 env 覆盖。 */
export const MPC_SERVICE_URL =
  process.env.NEXT_PUBLIC_MPC_SERVICE_URL || 'http://localhost:6003'

/** PocketX 会话本地持久化 key（存 email + MPC owner EOA 地址，不存任何密钥） */
export const POCKETX_SESSION_KEY = 'pocketx:session'
