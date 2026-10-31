import { cookieToInitialState } from 'wagmi'
import { config, DEFAULT_CHAIN } from '@/lib/wagmi/config'

/** 没有可用 cookie（新访客 / 首访的老用户）时的首屏状态：未连接 + 默认链。 */
export const defaultState = () => ({
  chainId: DEFAULT_CHAIN.id,
  connections: new Map(),
  current: null,
  status: 'disconnected' as const,
})

/**
 * 解析首屏钱包状态。返回值**永远不是 undefined**。
 *
 * 原因：`config` 是服务端模块单例，wagmi 只在 `initialState` 存在时才把状态写进
 * store；缺省会让上一个请求留下的链/连接漏进本次 SSR 的 HTML，与客户端首屏
 * 不一致（React #425）。
 *
 * 另外 cookie 是用户可控的输入：被截断/串改的 `wagmi.store` 会让
 * `cookieToInitialState` 内部的 `JSON.parse` 抛错，进而在服务端渲染阶段 500。
 * 这里统一降级为「未连接 + 默认链」，用户仍可正常打开页面并重新连接。
 */
export function resolveInitialState(cookie: string | null | undefined) {
  if (!cookie) return defaultState()
  try {
    return cookieToInitialState(config, cookie) ?? defaultState()
  } catch {
    return defaultState()
  }
}
