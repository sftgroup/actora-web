import { createConfig, createStorage, http } from 'wagmi'
import { injected, walletConnect, coinbaseWallet, safe } from 'wagmi/connectors'
import { ssrCookieStorage } from '@/lib/wagmi/storage'
import {
  DEFAULT_CHAIN,
  baseChain,
  bscChain,
  ethereumChain,
  supportedChains,
} from '@/lib/chains'

// 链对象（含 chainId / RPC / explorer）统一由 `lib/chains.ts` 从
// `@actora/sdk/chains` 派生；这里只负责 connectors、storage 与 transports。

export { DEFAULT_CHAIN, baseChain, bscChain, ethereumChain, supportedChains }

// WalletConnect 未配置真实 projectId 时不注册连接器：占位值会导致
// relay 握手失败并在控制台刷错误，也会让非 WC 用户误以为可用。
const wcProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim()
const hasWcProjectId = Boolean(wcProjectId && wcProjectId !== 'demo-project-id')

if (!hasWcProjectId && process.env.NODE_ENV !== 'test') {
  console.warn(
    '[wallet] WalletConnect disabled: NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is missing or set to demo-project-id',
  )
}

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
    ...(hasWcProjectId ? [walletConnect({ projectId: wcProjectId! })] : []),
    safe(),
  ],
  transports: {
    [bscChain.id]: http(bscChain.rpcUrls.default.http[0]),
    [ethereumChain.id]: http(ethereumChain.rpcUrls.default.http[0]),
    [baseChain.id]: http(baseChain.rpcUrls.default.http[0]),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
