// ---------------------------------------------------------------------------
// AgentX — @pocketx/sdk 白标客户端封装
// ---------------------------------------------------------------------------
// 统一入口：createMpcSigner（签名器）/ createAgentxPocketX（智能账户客户端）/
// signChallenge（Gateway 挑战签名）。
// 铁律：不接触任何私钥 —— 签名全部委托 MPC 服务（PocketX aa-sdk MpcSigner）。
//
// 说明：发布版 @pocketx/sdk@0.1.1 转出的 createSigner 工厂存在 email 透传缺陷
// （底层 @0xinfrax/aa-sdk@0.1.3 只转发 token，丢弃 email），而 MPC dev 服务以
// email 鉴权。因此签名器直接构造 aa-sdk MpcSigner（运行时原生支持 { email }），
// 白标智能账户仍走 @pocketx/sdk（createPocketX + getChainConfig + SmartWalletClient）。
// ---------------------------------------------------------------------------

import { createPocketX, getChainConfig } from '@pocketx/sdk'
import { MpcSigner } from '@0xinfrax/aa-sdk'
import type { Signer } from '@0xinfrax/aa-sdk'
import { MPC_SERVICE_URL } from './config'

/** AgentX 白标品牌（PocketX 默认品牌为 PocketX，这里注入 AgentX 品牌） */
export const AGENTX_BRAND = {
  name: 'AgentX',
  shortName: 'AX',
  primaryColor: '#8b5cf6',
} as const

export type { Signer } from '@0xinfrax/aa-sdk'

/**
 * 创建 MPC 签名器（email 鉴权）。address 必须是 MPC owner EOA 地址
 * （register/recover 返回的 address），而非 Kernel 智能账户地址。
 */
export function createMpcSigner(address: string, email: string): Signer {
  return new MpcSigner(address as `0x${string}`, MPC_SERVICE_URL, { email })
}

/**
 * Gateway 挑战签名。挑战为 ASCII 文本（agentx:auth:<ts>:<nonce>）：
 * aa-sdk MpcSigner 原样透传给 MPC 服务，服务端用 ethers.hashMessage 按 UTF-8
 * 文本做 EIP-191 personal_sign —— 与 Gateway 服务端 ethers.verifyMessage 语义一致，
 * 因此必须传入原始文本（不能先 hex 编码，否则双端哈希不一致）。
 * 强转 Hex 仅为满足 aa-sdk 类型签名。
 */
export async function signChallenge(signer: Signer, message: string): Promise<string> {
  return signer.signMessage(message as `0x${string}`)
}

/** 创建 AgentX 白标 PocketX 客户端（内置 OxaChain 19505 生产链配置，零硬编码） */
export function createAgentxPocketX() {
  return createPocketX({
    brand: AGENTX_BRAND,
    chainConfig: getChainConfig('oxachain'),
  })
}

/**
 * 预计算 Kernel 智能账户地址（counterfactual，无需部署）。
 * owner = MPC 签名器 → 智能账户由 MPC owner 派生，同一邮箱登录地址恒定。
 */
export async function predictSmartAccount(
  signer: Signer,
  salt?: bigint
): Promise<string | null> {
  const px = createAgentxPocketX()
  if (!px.wallet) return null
  const address = await px.wallet.predictAddress({ owner: signer, salt: salt ?? BigInt(0) })
  return address
}
