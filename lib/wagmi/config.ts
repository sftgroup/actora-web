import { createConfig, http } from 'wagmi'
import { injected, metaMask, walletConnect, coinbaseWallet, safe } from 'wagmi/connectors'
import { EXPLORER_URL_BY_CHAIN } from '@/lib/contract-addresses'

// 全链路统一取值：env 可覆盖，fallback 为生产默认值（链配置唯一来源）。

// BSC Mainnet (chain 56) — Agent 市场主链（2026-09-17 开通）。
// BNB 为原生 gas + 订阅结算资产。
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
// 链对象与 bscChain 同风格定义为普通字面量（不引用 wagmi/chains），
// 避免与自定义链混用时 Config 推导出不一致的 viem 类型。
const ETHEREUM_RPC_URL = process.env.NEXT_PUBLIC_ETHEREUM_RPC_URL || 'https://actora.codes/rpc/ethereum'
const BASE_RPC_URL = process.env.NEXT_PUBLIC_BASE_RPC_URL || 'https://actora.codes/rpc/base'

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
 * 前端支持的钱包链 —— BSC / Ethereum / Base。用户发布与订阅都在自己钱包
 * 所在的链上进行。
 */
export const supportedChains = [bscChain, ethereumChain, baseChain] as const

/** 钱包未连接或处于不受支持网络时的默认链。 */
export const DEFAULT_CHAIN = bscChain

export const config = createConfig({
  // SSR 模式：服务端与客户端首屏都渲染「未连接 + 默认链」，
  // 持久化的连接/链状态改在 hydration 完成后（effect）恢复。
  // 不开启时 wagmi 会在 render 阶段同步回填 localStorage 里的 chainId，
  // 客户端首屏即与静态 HTML 不一致（React #425/#418/#423 水合报错）。
  ssr: true,
  chains: [bscChain, ethereumChain, baseChain],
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
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
