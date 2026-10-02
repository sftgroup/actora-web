// ---------------------------------------------------------------------------
// Actora — @pocketx/sdk 白标客户端封装
// ---------------------------------------------------------------------------
// 统一入口：createMpcSigner（签名器）/ createActoraPocketX（智能账户客户端）/
// signChallenge（Gateway 挑战签名）。
// 铁律：不接触任何私钥 —— 签名全部委托 MPC 服务（PocketX aa-sdk MpcSigner）。
//
// 说明：发布版 @pocketx/sdk@0.1.1 转出的 createSigner 工厂存在 email 透传缺陷
// （底层 @0xinfrax/aa-sdk@0.1.3 只转发 token，丢弃 email），而 MPC dev 服务以
// email 鉴权。因此签名器直接构造 aa-sdk MpcSigner（运行时原生支持 { email }），
// 白标智能账户仍走 @pocketx/sdk（createPocketX + getChainConfig + SmartWalletClient）。
// ---------------------------------------------------------------------------

import { createPocketX, getChainConfig } from '@pocketx/sdk'
import type { ChainAAConfig } from '@0xinfrax/aa-sdk'
import {
  MpcSigner,
  BundlerClient,
  createAAClient,
  createKernelAccount,
  buildUserOp,
  signUserOp,
  estimateFeesPerGas,
  entryPointAbi,
  rootNonceKey,
  FALLBACK_GAS,
  DEFAULT_GAS_PRICE,
} from '@0xinfrax/aa-sdk'
import { encodeFunctionData } from 'viem'
import type { Signer } from '@0xinfrax/aa-sdk'
import { MPC_SERVICE_URL, OXACHAIN_RPC_URL, OXACHAIN_BUNDLER_URL } from './config'
import { ACTORA_BRAND } from './brand'

/** 默认链（OxaChain 19505 内部测试网） */
export const DEFAULT_CHAIN_ALIAS = 'oxachain'

/**
 * 链配置 env 覆盖：@pocketx/sdk 内置 OxaChain 模板的 rpcUrl/bundler 为历史失效值
 * （rpc-oxa 对外不可达、bundler 主机已停用），故用 Actora 自有端点显式覆盖，
 * 作为 getChainConfig 第二参数传入，业务代码零硬编码。
 */
const CHAIN_ENV_OVERRIDES: Record<string, string | undefined> = {
  AA_OXACHAIN_RPC_URL: OXACHAIN_RPC_URL,
  AA_OXACHAIN_BUNDLERS: OXACHAIN_BUNDLER_URL,
}

/** 钱包可切换链（B-2 多链）：OxaChain（默认）+ Base Sepolia（aa-sdk 内置模板） */
export interface WalletChainOption {
  id: string
  /** 链 ID（数字，getChainConfig 解析） */
  chainId: number
  /** 展示名 */
  label: string
}

/** 返回钱包支持的链列表（chainId 由 getChainConfig 解析；未配置 env 的链优雅跳过） */
export function getWalletChains(): WalletChainOption[] {
  const chains: WalletChainOption[] = []
  for (const c of [
    { id: 'oxachain', label: 'OxaChain' },
    { id: 'base-sepolia', label: 'Base Sepolia' },
  ] as const) {
    try {
      chains.push({ id: c.id, label: c.label, chainId: getChainConfig(c.id, CHAIN_ENV_OVERRIDES).chainId })
    } catch {
      // 该链 RPC env 未配置（如 AA_BASE_SEPOLIA_RPC_URL），跳过不展示
    }
  }
  return chains
}

/** 按别名解析链配置（'oxachain' 内置生产模板 + Actora 自有端点覆盖；其余委托 aa-sdk） */
export function resolveChainConfig(alias: string = DEFAULT_CHAIN_ALIAS): ChainAAConfig {
  return getChainConfig(alias, CHAIN_ENV_OVERRIDES)
}

export type { Signer } from '@0xinfrax/aa-sdk'

/**
 * 创建 MPC 签名器（email 鉴权）。address 必须是 MPC owner EOA 地址
 * （register/recover 返回的 address），而非 Kernel 智能账户地址。
 */
export function createMpcSigner(address: string, email: string): Signer {
  return new MpcSigner(address as `0x${string}`, MPC_SERVICE_URL, { email })
}

/**
 * Gateway 挑战签名。挑战为 ASCII 文本（actora:auth:<ts>:<nonce>）：
 * aa-sdk MpcSigner 原样透传给 MPC 服务，服务端用 ethers.hashMessage 按 UTF-8
 * 文本做 EIP-191 personal_sign —— 与 Gateway 服务端 ethers.verifyMessage 语义一致，
 * 因此必须传入原始文本（不能先 hex 编码，否则双端哈希不一致）。
 * 强转 Hex 仅为满足 aa-sdk 类型签名。
 */
export async function signChallenge(signer: Signer, message: string): Promise<string> {
  return signer.signMessage(message as `0x${string}`)
}

/** 创建 Actora 白标 PocketX 客户端（缺省 OxaChain 19505 生产链配置，零硬编码） */
export function createActoraPocketX(chainConfig: ChainAAConfig = resolveChainConfig()) {
  return createPocketX({
    brand: ACTORA_BRAND,
    chainConfig,
  })
}

/**
 * 预计算 Kernel 智能账户地址（counterfactual，无需部署）。
 * owner = MPC 签名器 → 智能账户由 MPC owner 派生，同一邮箱登录地址恒定。
 * 注意：地址绑定 chainId（Kernel immutable），不同链地址不同。
 */
export async function predictSmartAccount(
  signer: Signer,
  salt?: bigint,
  chainConfig: ChainAAConfig = resolveChainConfig()
): Promise<string | null> {
  const px = createActoraPocketX(chainConfig)
  if (!px.wallet) return null
  const address = await px.wallet.predictAddress({ owner: signer, salt: salt ?? BigInt(0) })
  return address
}

// ---------------------------------------------------------------------------
// A-3 智能账户余额查询（Native OXA / ERC-20）
// ---------------------------------------------------------------------------

/** ERC-20 balanceOf ABI */
const ERC20_BALANCE_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
  },
] as const

/** 查询智能账户 Native 余额（wei） */
export async function getSmartAccountBalance(
  smartAccount: string,
  chainConfig: ChainAAConfig = resolveChainConfig()
): Promise<bigint> {
  const client = createAAClient(chainConfig)
  return client.getBalance({ address: smartAccount as `0x${string}` })
}

/** 查询智能账户指定 ERC-20 代币余额（原生单位，非十进制） */
export async function getSmartAccountErc20Balance(
  smartAccount: string,
  token: `0x${string}`,
  chainConfig: ChainAAConfig = resolveChainConfig()
): Promise<bigint> {
  const client = createAAClient(chainConfig)
  return client.readContract({
    address: token,
    abi: ERC20_BALANCE_ABI,
    functionName: 'balanceOf',
    args: [smartAccount as `0x${string}`],
  })
}

// ---------------------------------------------------------------------------
// A-4 智能账户转账（Native OXA / ERC-20，UserOp 签名上链）
// ---------------------------------------------------------------------------

/** ERC-20 transfer ABI（需 return bool，兼容 USDT/OXA 等标准代币） */
const ERC20_TRANSFER_ABI = [
  {
    type: 'function',
    name: 'transfer',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
  },
] as const

export interface SmartAccountTransferResult {
  /** 智能账户地址 */
  smartAccount: string
  /** 本次是否触发懒部署 */
  deployed: boolean
  /** ERC-4337 userOpHash */
  userOpHash: string
  /** 交易 hash（bundler 收据） */
  txHash?: string
  /** 实际广播的 bundler 端点 */
  bundlerUrl: string
  /** 收据状态：success / failed / pending（无收据时） */
  receiptStatus?: 'success' | 'failed'
}

export interface SmartAccountTransferParams {
  /** MPC 签名器（owner EOA） */
  signer: Signer
  /** 收款地址 */
  to: `0x${string}`
  /** Native 转账金额（wei）；若传 token 则忽略 */
  valueWei?: bigint
  /** ERC-20 代币地址；提供则执行 transfer(to, valueWei)，缺省 Native */
  token?: `0x${string}`
  /** 部署 salt（缺省 0，与登录时 predictSmartAccount 一致） */
  salt?: bigint
  /** 等待收据超时（ms），缺省 120s */
  waitTimeoutMs?: number
  /** 阶段回调（UI 子状态：sign / broadcast / confirmed） */
  onStage?: (stage: 'sign' | 'broadcast' | 'confirmed') => void
  /** 目标链配置（B-2 多链；缺省当前默认链） */
  chainConfig?: ChainAAConfig
}

/**
 * 智能账户转账：地址/部署 → nonce → build UserOp → gas/fee 估算 →
 * MPC 签名 → bundler 广播 → 轮询收据。
 * 铁律：签名由 MPC 服务完成，不接触任何私钥。
 */
export async function transferFromSmartAccount(
  params: SmartAccountTransferParams
): Promise<SmartAccountTransferResult> {
  const { signer, to, valueWei = BigInt(0), token, salt, waitTimeoutMs, onStage, chainConfig } = params
  const cfg = chainConfig ?? resolveChainConfig()
  const client = createAAClient(cfg)

  // ① 地址预测 + 部署状态 + factory（counterfactual，无需上链）
  const account = await createKernelAccount({ owner: signer, chainConfig: cfg, salt: salt ?? BigInt(0) })
  const { address, factory, factoryData } = account

  // ② nonce（EntryPoint 常规序列 key=0，即 ROOT validator nonce key）
  const nonce = await client.readContract({
    address: cfg.entryPoint as `0x${string}`,
    abi: entryPointAbi,
    functionName: 'getNonce',
    args: [address, rootNonceKey],
  })

  // ③ 组装 call：ERC-20 → transfer(to, amount)；Native → 原生转账
  const call = token
    ? {
        target: token,
        value: BigInt(0),
        data: encodeFunctionData({
          abi: ERC20_TRANSFER_ABI,
          functionName: 'transfer',
          args: [to, valueWei],
        }),
      }
    : { target: to, value: valueWei, data: '0x' as const }

  // ④ 构建未签名 UserOp（未部署时携带 factory/factoryData 顺带部署）
  let op = buildUserOp({
    sender: address,
    nonce,
    call,
    factory: account.isDeployed ? undefined : factory,
    factoryData: account.isDeployed ? undefined : factoryData,
  })

  // ⑤ gas + fee 估算（失败用保守兜底，不阻断转账）
  const bundler = new BundlerClient(cfg)
  try {
    op = { ...op, ...(await bundler.estimateUserOperationGas(op)) }
  } catch {
    op = { ...op, ...FALLBACK_GAS }
  }
  try {
    op = { ...op, ...(await estimateFeesPerGas(cfg)) }
  } catch {
    op = { ...op, maxFeePerGas: DEFAULT_GAS_PRICE, maxPriorityFeePerGas: DEFAULT_GAS_PRICE }
  }

  // ⑥ MPC 签名（owner 对 EIP-712 userOpHash 签名；MPC 服务 TSS 完成，客户端无私钥）
  op = await signUserOp(op, cfg.entryPoint as `0x${string}`, cfg.chainId, signer)
  onStage?.('sign')

  // ⑦ 广播 + 轮询收据（内置多端点容灾）
  const result = await bundler.sendUserOperation(op, {
    waitTimeoutMs: waitTimeoutMs ?? 120_000,
    onBroadcast: () => onStage?.('broadcast'),
  })
  onStage?.('confirmed')

  return {
    smartAccount: address,
    deployed: !account.isDeployed,
    userOpHash: result.userOpHash,
    txHash: result.receipt?.txHash,
    bundlerUrl: result.bundlerUrl,
    receiptStatus: result.receipt ? (result.receipt.success ? 'success' : 'failed') : undefined,
  }
}
