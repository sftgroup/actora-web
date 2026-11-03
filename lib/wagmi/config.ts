import { createConfig, createStorage, http } from 'wagmi'
import { injected, walletConnect, coinbaseWallet, safe } from 'wagmi/connectors'
import { ssrCookieStorage } from '@/lib/wagmi/storage'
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
  // SSR 模式：首屏状态由根布局从 cookie 读出后经 `initialState` 注入（见 app/layout.tsx），
  // 服务端与客户端渲染同一份「链 + 连接态」，避免 Hydrate 在 render 阶段回填
  // localStorage 造成的 React #425 / #418 / #423。持久化仍以 localStorage 为准，
  // cookie 只是给服务端看的镜像（见 lib/wagmi/storage.ts）。
  ssr: true,
  storage: createStorage({ storage: ssrCookieStorage }),
  chains: [bscChain, ethereumChain, baseChain],
  connectors: [
    // MetaMask 入口走「已安装扩展」的注入通道，不再经 @metamask/sdk 中继：
    // 受限网络下 SDK 连不上 metamask-sdk 域名会一直挂起（2026-11-04 注入私钥
    // E2E 复验：SDK 连接器 20s 无响应，injected 63ms 连通）。MetaMask 移动端
    // 扫码仍可由 WalletConnect 覆盖。
    injected({ target: 'metaMask' }),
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
