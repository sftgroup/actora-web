'use client'

import { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { WagmiProvider } from 'wagmi'
import { config } from '@/lib/wagmi/config'
import { resolveInitialState } from '@/lib/wagmi/initial-state'
import { captureChannelRef } from '@/lib/channel-attribution'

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
  /**
   * 根布局从请求头透传的 cookie：服务端据此还原首屏钱包状态（见 app/layout.tsx）。
   * 必填（允许显式 null）：config 是进程级单例，漏传会让上一个请求的状态漏进
   * 本次 SSR，因此这里不提供可选默认值。
   */
  cookie: string | null
}

export function CustomWagmiProvider({ children, cookie }: WagmiProviderProps) {
  // 始终给出 initialState —— 无 cookie 时为「未连接 + 默认链」，见 resolveInitialState。
  const initialState = resolveInitialState(cookie)
  // 落地页的 ?ref= 在首屏即持久化：站内跳转会丢 query，晚了就归因不到。
  useEffect(() => { captureChannelRef() }, [])
  return (
    <QueryClientProvider client={queryClient}>
      <WagmiProvider config={config} initialState={initialState}>
        {children}
      </WagmiProvider>
    </QueryClientProvider>
  )
}
