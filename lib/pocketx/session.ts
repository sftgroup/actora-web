// ---------------------------------------------------------------------------
// AgentX — 钱包内 SessionKey 免确认（B-1）
// ---------------------------------------------------------------------------
// 钱包 owner（MPC）在 UI 中授权一个 session key（限额 valueLimit/dailyLimit +
// 有效期 validAfter/validUntil）→ buildEnableSessionUserOp + signEnableUserOp
// （owner 对 ENABLE digest 签名 + session key 对 userOpHash 签名）→ bundler
// 广播 enable UserOp → 链上 Session 模块（OxaChain 0x78fb6c66…283915）生效。
// 撤销走 buildDisableSessionUserOp（owner ECDSA 签名 root nonce UserOp）。
//
// ⚠️ 私钥边界：session key 是**权限受限的 agent 代签密钥**（非 MPC owner 私钥，
// 符合 ERC-4337 Session Key 标准实践）；生成后仅本地持久化，供「免确认自动
// 执行」的 agent 侧（Engine/gateway）使用，可经 UI 导出部署。
// ---------------------------------------------------------------------------

import type { Hex } from 'viem'
import type { Address, PrivateKeyAccount } from 'viem/accounts'
import { generatePrivateKey, privateKeyToAccount, sign } from 'viem/accounts'
import type { ChainAAConfig } from '@0xinfrax/aa-sdk'
import {
  BundlerClient,
  createAAClient,
  buildEnableSessionUserOp,
  signEnableUserOp,
  buildDisableSessionUserOp,
  estimateFeesPerGas,
  signUserOp,
  ANY_TRANSFER_SENTINEL,
  FALLBACK_GAS,
  DEFAULT_GAS_PRICE,
} from '@0xinfrax/aa-sdk'
import type { SessionPolicy, Signer, UserOperationV7 } from '@0xinfrax/aa-sdk'

/** 授权目标哨兵：任意地址原生币转账（session-module 编码约定） */
export const ANY_TARGET = ANY_TRANSFER_SENTINEL

/** 已授权会话记录（localStorage 持久化，按钱包地址隔离） */
export interface WalletSessionRecord {
  sessionId: string
  /** session key 地址（agent 侧签名身份） */
  signer: string
  /** session key 私钥（权限受限；导出部署到 Engine/gateway 驱动自动执行） */
  privateKey: string
  /** 生效时间（unix 秒） */
  validAfter: number
  /** 到期时间（unix 秒） */
  validUntil: number
  /** 单笔限额（wei；0 = 不限） */
  valueLimitWei: string
  /** 日限额（wei；0 = 不限） */
  dailyLimitWei: string
  /** 授权目标（ANY_TARGET = 任意地址） */
  target: string
  chainId: number
  createdAt: number
  status: 'enabled' | 'disabled'
}

/** SessionKey 授权参数 */
export interface EnableSessionKeyParams {
  /** owner（MPC）签名器 */
  ownerSigner: Signer
  chainConfig: ChainAAConfig
  /** 智能账户地址（session 绑定账户） */
  account: Address
  /** 生效时间（unix 秒；缺省 now） */
  validAfter?: number
  /** 到期时间（unix 秒；缺省 30 天后） */
  validUntil?: number
  /** 单笔限额（wei；缺省 0 = 不限） */
  valueLimitWei?: bigint
  /** 日限额（wei；缺省 0 = 不限） */
  dailyLimitWei?: bigint
  /** 授权目标（缺省 ANY_TARGET = 任意地址转账） */
  target?: Address
  /** 等待收据超时（ms） */
  waitTimeoutMs?: number
  onStage?: (stage: 'sign' | 'broadcast' | 'confirmed') => void
}

export interface EnableSessionKeyResult {
  sessionId: string
  /** session key 地址 */
  signer: string
  /** session key 私钥（导出部署到 agent/Engine 驱动自动执行） */
  privateKey: string
  userOpHash: string
  txHash?: string
  receiptStatus?: 'success' | 'failed'
}

/** 撤销 SessionKey 参数 */
export interface DisableSessionKeyParams {
  ownerSigner: Signer
  chainConfig: ChainAAConfig
  account: Address
  sessionId: string
  waitTimeoutMs?: number
  onStage?: (stage: 'sign' | 'broadcast' | 'confirmed') => void
}

export interface DisableSessionKeyResult {
  sessionId: string
  userOpHash: string
  txHash?: string
  receiptStatus?: 'success' | 'failed'
}

/** 生成 session key 对（随机 EOA；非 MPC owner 私钥，权限受限） */
export function createSessionKeyPair(): { account: PrivateKeyAccount; privateKey: Hex } {
  const privateKey = generatePrivateKey()
  return { account: privateKeyToAccount(privateKey), privateKey }
}

/**
 * 包装 session key 为 aa-sdk Signer：signUserOp 直接对 EIP-712 digest 做
 * prehashed ECDSA 签名（与 Kernel ECDSA validator ecrecover 语义一致，
 * 对齐 MPC digest 签名链路）。
 */
export function toSessionKeySigner(privateKey: Hex, account?: PrivateKeyAccount): Signer {
  const acc = account ?? privateKeyToAccount(privateKey)
  return {
    type: 'session-key',
    address: acc.address,
    signUserOp: async (hash: Hex): Promise<Hex> => sign({ hash, privateKey, to: 'hex' }),
    signMessage: async (message: Hex): Promise<Hex> => acc.signMessage({ message: { raw: message } }),
  }
}

/** 估算 + fee（失败保守兜底，与转账链路一致） */
async function estimateGasAndFees(
  bundler: BundlerClient,
  op: UserOperationV7,
  cfg: ChainAAConfig
): Promise<Partial<UserOperationV7>> {
  let gas: Partial<UserOperationV7> = {}
  try {
    gas = await bundler.estimateUserOperationGas(op)
  } catch {
    gas = { ...FALLBACK_GAS }
  }
  try {
    gas = { ...gas, ...(await estimateFeesPerGas(cfg)) }
  } catch {
    gas = {
      ...gas,
      maxFeePerGas: DEFAULT_GAS_PRICE,
      maxPriorityFeePerGas: DEFAULT_GAS_PRICE,
    }
  }
  return gas
}

/**
 * 钱包内 SessionKey 授权（B-1）：
 * 生成 session key → build enable draft（owner 对 ENABLE digest 签名授权安装
 * Session 模块 + 授权本次 enable op）→ gas 估算后重建（digest 绑定 gas）→
 * signEnableUserOp（owner MPC + session key 双签名）→ bundler 广播。
 */
export async function enableSessionKey(
  params: EnableSessionKeyParams
): Promise<EnableSessionKeyResult> {
  const {
    ownerSigner,
    chainConfig,
    account,
    validAfter,
    validUntil,
    valueLimitWei = BigInt(0),
    dailyLimitWei = BigInt(0),
    target = ANY_TARGET,
    waitTimeoutMs,
    onStage,
  } = params

  const client = createAAClient(chainConfig)
  const bundler = new BundlerClient(chainConfig)

  // ① 生成 session key 对 + 策略（限额/有效期/目标白名单）
  const { account: skAccount, privateKey } = createSessionKeyPair()
  const sessionId = generatePrivateKey()
  const now = Math.floor(Date.now() / 1000)
  const policy: SessionPolicy = {
    network: 'evm',
    sessionId,
    signer: skAccount.address,
    validAfter: BigInt(validAfter ?? now),
    validUntil: BigInt(validUntil ?? now + 30 * 24 * 3600),
    permissions: [
      {
        targets: [target],
        selectors: [],
        valueLimit: valueLimitWei,
        countLimit: 0,
        dailyLimit: dailyLimitWei,
      },
    ],
  }

  // ② build enable draft（gas 缺省 0）→ 估算 gas/fee
  let draft = await buildEnableSessionUserOp({ client, chainConfig, account, policy })
  const gas = await estimateGasAndFees(bundler, draft.op, chainConfig)

  // ③ 带 gas 重建（ENABLE digest 绑定 nonce/gas，必须用估算后的 draft 签名）
  draft = await buildEnableSessionUserOp({ client, chainConfig, account, policy, gas })

  // ④ owner（MPC）对 enable digest + session key 对 userOpHash 双签名
  const skSigner = toSessionKeySigner(privateKey, skAccount)
  const op = await signEnableUserOp({ chainConfig, draft, ownerSigner, agentSigner: skSigner })
  onStage?.('sign')

  // ⑤ 广播 + 轮询收据
  const result = await bundler.sendUserOperation(op, {
    waitTimeoutMs: waitTimeoutMs ?? 120_000,
    onBroadcast: () => onStage?.('broadcast'),
  })
  onStage?.('confirmed')

  return {
    sessionId,
    signer: skAccount.address,
    privateKey,
    userOpHash: result.userOpHash,
    txHash: result.receipt?.txHash,
    receiptStatus: result.receipt ? (result.receipt.success ? 'success' : 'failed') : undefined,
  }
}

/**
 * 撤销 SessionKey（B-1）：build disable draft（uninstall + disableSession +
 * invalidateNonce 批量）→ gas 估算后重建（digest 绑定 gas）→ owner MPC 签名
 * （root nonce key ECDSA）→ bundler 广播。
 */
export async function disableSessionKey(
  params: DisableSessionKeyParams
): Promise<DisableSessionKeyResult> {
  const { ownerSigner, chainConfig, account, sessionId, waitTimeoutMs, onStage } = params

  const client = createAAClient(chainConfig)
  const bundler = new BundlerClient(chainConfig)

  let draft = await buildDisableSessionUserOp({ client, chainConfig, account, sessionId })
  const gas = await estimateGasAndFees(bundler, draft.op, chainConfig)
  draft = await buildDisableSessionUserOp({ client, chainConfig, account, sessionId, gas })

  const op = await signUserOp(draft.op, chainConfig.entryPoint, chainConfig.chainId, ownerSigner)
  onStage?.('sign')

  const result = await bundler.sendUserOperation(op, {
    waitTimeoutMs: waitTimeoutMs ?? 120_000,
    onBroadcast: () => onStage?.('broadcast'),
  })
  onStage?.('confirmed')

  return {
    sessionId,
    userOpHash: result.userOpHash,
    txHash: result.receipt?.txHash,
    receiptStatus: result.receipt ? (result.receipt.success ? 'success' : 'failed') : undefined,
  }
}
