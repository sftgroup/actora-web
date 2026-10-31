/**
 * wagmi 状态持久化：localStorage 为准，同时镜像一份到 cookie。
 *
 * 为什么需要 cookie：页面是静态预渲染的，服务端读不到 localStorage，只能渲染
 * 「未连接 + 默认链」；回访用户的链/连接态要等 hydration 才回填，首屏文本与
 * 静态 HTML 不一致 → React #425 / #418 / #423。根布局读到 cookie 后把
 * `initialState` 传给 WagmiProvider，服务端与客户端首屏渲染同一份状态。
 *
 * 为什么 cookie 不能取代 localStorage：单个 cookie 约 4 KB，超限会被浏览器
 * 直接丢弃；且显式加 max-age，避免 wagmi 自带的 cookieStorage（会话 cookie）
 * 在浏览器重启后丢失连接。
 */
const MAX_AGE = 60 * 60 * 24 * 365

/** HTTPS 下加 `Secure`，避免 cookie 走明文回退；本地 http 调试不受影响。 */
const secureAttr = () =>
  typeof window !== 'undefined' && window.location.protocol === 'https:' ? ';secure' : ''

/**
 * 首次读取之前的写入全部丢弃。
 * 原因：`ssr: true` 时 persist 会跳过自动 hydrate（`skipHydration`），但 wagmi 在
 * 创建 store 后仍会立刻 `setState(默认状态)`，这一次写入早于挂载后的 rehydrate
 * （实测 ~29ms 写、~115ms 读），会把 localStorage 里上一份链/连接覆盖成默认值。
 * 该写入的内容必然是默认状态：没有保留价值，丢弃后才能让老用户平滑迁移。
 */
let readBefore = false

export const ssrCookieStorage = {
  getItem(key: string) {
    if (typeof window === 'undefined') return null
    readBefore = true
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string) {
    if (typeof window === 'undefined' || !readBefore) return
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // 配额/隐私模式下写入失败：不阻断页面，退化为本次会话内存态。
    }
    // 写入失败（超限被浏览器丢弃）会退化为「挂载后从 localStorage 恢复」，不影响正确性。
    document.cookie = `${key}=${value};path=/;samesite=Lax;max-age=${MAX_AGE}${secureAttr()}`
  },
  removeItem(key: string) {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.removeItem(key)
    } catch {
      // 同上：清理失败不影响后续恢复流程。
    }
    document.cookie = `${key}=;path=/;samesite=Lax;max-age=0${secureAttr()}`
  },
}
