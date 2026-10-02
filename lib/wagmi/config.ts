import { createConfig, http } from 'wagmi'
import { injected, metaMask, walletConnect, coinbaseWallet, safe } from 'wagmi/connectors'
import { EXPLORER_URL_BY_CHAIN } from '@/lib/contract-addresses'

// 全链路统一取值：env 可覆盖，fallback 为生产默认值（链配置唯一来源）。
const RPC_URL = process.env.NEXT_PUBLIC_OXACHAIN_RPC_URL || 'https://rpc-oxa.0xainet.top'

// OxaChain L1 — the ONLY chain supported by Actora platform
// Chain ID 19505, Clique PoA, Shanghai+Cancun, gas token OXA
// RPC: https://rpc-oxa.0xainet.top  Explorer: https://explorer-oxa.0xainet.top
export const oxaChain = {
  id: 19505,
  name: 'OxaChain L1',
  network: 'oxachain',
  nativeCurrency: {
    decimals: 18,
    name: 'OXA',
    symbol: 'OXA',
  },
  rpcUrls: {
    public: { http: [RPC_URL] },
    default: { http: [RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: 'OxaChain Explorer',
      url: EXPLORER_URL_BY_CHAIN.oxachain,
    },
  },
} as const

// BSC Mainnet (chain 56) — Agent 市场开通（2026-09-17）。钱包连接 OxaChain
// 时订阅 BSC agent 会触发 switchChain；BNB 为原生 gas + 订阅结算资产。
const BSC_RPC_URL = process.env.NEXT_PUBLIC_BSC_RPC_URL || 'https://bsc-rpc.publicnode.com'

export const bscChain = {
  id: 56,
  name: 'BNB Smart Chain',
  network: 'bsc',
  nativeCurrency: {
    decimals: 18,
    name: 'BNB',
    symbol: 'BNB',
  },
  rpcUrls: {
    public: { http: [BSC_RPC_URL] },
    default: { http: [BSC_RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: 'BscScan',
      url: EXPLORER_URL_BY_CHAIN.bsc,
    },
  },
} as const

// Ethereum / Base 主网 — Agent 市场（2026-09-17 开通）。原生币均为 ETH，
// 订阅走各链 SubscriptionManager，支付可用原生 ETH 或白名单 USDT/USDC。
// 链对象与 oxaChain/bscChain 同风格定义为普通字面量（不引用 wagmi/chains），
// 避免与自定义链混用时 Config 推导出不一致的 viem 类型。
const ETHEREUM_RPC_URL = process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL || 'https://ethereum-rpc.publicnode.com'
const BASE_RPC_URL = process.env.NEXT_PUBLIC_BASE_RPC_URL || 'https://base-rpc.publicnode.com'

export const ethereumChain = {
  id: 1,
  name: 'Ethereum',
  network: 'ethereum',
  nativeCurrency: {
    decimals: 18,
    name: 'Ether',
    symbol: 'ETH',
  },
  rpcUrls: {
    public: { http: [ETHEREUM_RPC_URL] },
    default: { http: [ETHEREUM_RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: 'Etherscan',
      url: EXPLORER_URL_BY_CHAIN.ethereum,
    },
  },
} as const

export const baseChain = {
  id: 8453,
  name: 'Base',
  network: 'base',
  nativeCurrency: {
    decimals: 18,
    name: 'Ether',
    symbol: 'ETH',
  },
  rpcUrls: {
    public: { http: [BASE_RPC_URL] },
    default: { http: [BASE_RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: 'BaseScan',
      url: EXPLORER_URL_BY_CHAIN.base,
    },
  },
} as const

/**
 * 前端支持的钱包链 —— **仅对外市场链**。OxaChain(19505) 是平台内部测试网，
 * 不作为用户可选网络（其 gas 币 OXA 不对外发放）；用户发布与订阅都在自己钱包
 * 所在的 BSC / Ethereum / Base 上进行。`oxaChain` 仍导出，供需要直连该链的
 * 内部只读客户端（如 lib/a2a-utils.ts）复用同一份链定义。
 */
export const supportedChains = [bscChain, ethereumChain, baseChain] as const

/** 钱包未连接或处于不受支持网络时的默认链。 */
export const DEFAULT_CHAIN = bscChain

export const config = createConfig({
  // oxaChain 仅作**内部链注册**：平台内部轨道（x402/pocketx/AA）的只读客户端与
  // 少量历史数据读取仍需要它，故保留在 wagmi config 中；但它不在 supportedChains
  // （UI 可选网络）里，用户界面不会出现 OxaChain。
  chains: [bscChain, ethereumChain, baseChain, oxaChain],
  connectors: [
    metaMask(),
    injected(),
    coinbaseWallet({ appName: 'Actora' }),
    walletConnect({
      projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || 'demo-project-id',
    }),
    safe(),
  ],
  transports: {
    [bscChain.id]: http(BSC_RPC_URL),
    [ethereumChain.id]: http(ETHEREUM_RPC_URL),
    [baseChain.id]: http(BASE_RPC_URL),
    [oxaChain.id]: http(RPC_URL),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
