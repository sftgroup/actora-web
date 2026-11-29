'use client'

import { useEffect } from 'react'

/**
 * PWA 注册组件: 在客户端挂载后注册 service worker。
 * 仅做注册,不做任何渲染。
 *
 * 版本失效机制：
 *  - 注册 URL 带构建期 build id（/sw.js?v=<id>），每次部署值都不同；
 *  - sw.js 用该版本号派生 cache 名，新 SW activate 时清掉旧 cache；
 *  - 已受旧 SW 控制的页面在新 SW 接管后自动刷新一次，拿到新构建资源。
 */
export function PwaRegister() {
  useEffect(() => {
    // 开发环境不注册：sw 的 cache-first 会缓存 dev chunk，导致改代码后页面仍旧
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    const version = process.env.NEXT_PUBLIC_BUILD_ID || 'dev'
    // 只有原本已被 SW 控制时才在接管后刷新，避免首次安装也触发一次整页 reload
    const hadController = !!navigator.serviceWorker.controller
    let reloading = false

    const onControllerChange = () => {
      if (reloading || !hadController) return
      reloading = true
      window.location.reload()
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    let onVisibilityChange: (() => void) | undefined

    const register = () => {
      navigator.serviceWorker
        .register(`/sw.js?v=${version}`, { updateViaCache: 'none' })
        .then((registration) => {
          // 页面重新可见时主动查一次更新，避免长期打开的标签页停留在旧版本
          onVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
              registration.update().catch(() => {})
            }
          }
          document.addEventListener('visibilitychange', onVisibilityChange)
        })
        .catch((err) => {
          console.error('[PwaRegister] Service worker registration failed:', err)
        })
    }

    // 等待页面加载完成再注册,避免与首屏资源竞争；
    // hydration 晚于 load 时（生产环境常见）load 事件已错过，需立即注册
    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register)
    }
    return () => {
      window.removeEventListener('load', register)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      if (onVisibilityChange) document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return null
}
