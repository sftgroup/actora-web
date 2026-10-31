'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cookieToInitialState, WagmiProvider } from 'wagmi'
import { config, DEFAULT_CHAIN } from '@/lib/wagmi/config'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

interface WagmiProviderProps {
  children: React.ReactNode
  /** 根布局从请求头透传的 cookie：服务端据此还原首屏钱包状态（见 app/layout.tsx）。 */
  cookie?: string | null
}

/** 没有 cookie（新访客 / 首访的老用户）时的首屏状态。 */
const defaultState = () => ({
  chainId: DEFAULT_CHAIN.id,
  connections: new Map(),
  current: null,
  status: 'disconnected' as const,
})

export function CustomWagmiProvider({ children, cookie }: WagmiProviderProps) {
  // 必须始终给出 initialState：config 是进程级单例，服务端只在 initialState
  // 存在时才会把状态写进 store；缺省时上一次请求留下的链/连接会漏到本次 SSR 的
  // HTML 里，与客户端首屏不一致（React #425）。
  const initialState = cookieToInitialState(config, cookie ?? undefined) ?? defaultState()
  return (
    <QueryClientProvider client={queryClient}>
      <WagmiProvider config={config} initialState={initialState}>
        {children}
      </WagmiProvider>
    </QueryClientProvider>
  )
}
