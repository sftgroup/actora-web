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

/** InfraXEscrow — 订阅费托管金库（对齐 gateway aaEscrowAddress） */
export const AA_ESCROW_ADDRESS =
  (process.env.NEXT_PUBLIC_AA_ESCROW_ADDRESS || '0x8bf8ffee86f1d4a160f0953eb13bedcbf99eaf9e') as `0x${string}`

/** ERC-4337 EntryPoint v0.7（对齐 gateway aaEntryPointOxaChain） */
export const AA_ENTRYPOINT_V07 =
  (process.env.NEXT_PUBLIC_AA_ENTRYPOINT_V07 || '0x97e4cddcffeaf4580bc6315fee512f2b2d82798a') as `0x${string}`

/** relay A-10 服务费预扣 ~0.00246 OXA/次（结算按实际退差，2026-08-19 生产实证） */
export const AA_RELAY_SERVICE_FEE_WEI = BigInt('2460000000000000')
