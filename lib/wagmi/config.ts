import { createConfig, http } from 'wagmi'
import { injected, metaMask, walletConnect, coinbaseWallet, safe } from 'wagmi/connectors'
import { A2A_PROTOCOL_ADDRESS } from '@/lib/contract-addresses'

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
      url: 'https://explorer-oxa.0xainet.top',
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
      url: 'https://bscscan.com',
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
      url: 'https://etherscan.io',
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
      url: 'https://basescan.org',
    },
  },
} as const

/** 前端支持的链（wagmi createConfig.chains 与钱包切网白名单） */
export const supportedChains = [oxaChain, bscChain, ethereumChain, baseChain] as const

// A2AProtocolRegistry — env 可覆盖，fallback 为生产 OxaChain 部署地址。
export const A2A_REGISTRY = (process.env.NEXT_PUBLIC_A2A_PROTOCOL_ADDRESS || '0x7F42a7dC4A0F3C107664C3750bE1B5B6fa6BEb86') as `0x${string}`

// 已知 token 元数据（平台费 / 订阅展示共用）。OxaChain 订阅仅接受 whitelist
// 代币；native OXA（address(0)）为默认结算资产。此前硬编码的以太坊主网
// USDC/DAI 地址在 OxaChain 上不存在，已移除（避免订阅选择无效 token）。
export const KNOWN_TOKEN_META: Record<string, { symbol: string; decimals: number }> = {
  '0x0000000000000000000000000000000000000000': { symbol: 'OXA', decimals: 18 },
}

export const config = createConfig({
  chains: [oxaChain, bscChain, ethereumChain, baseChain],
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
    [oxaChain.id]: http(RPC_URL),
    [bscChain.id]: http(BSC_RPC_URL),
    [ethereumChain.id]: http(ETHEREUM_RPC_URL),
    [baseChain.id]: http(BASE_RPC_URL),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
