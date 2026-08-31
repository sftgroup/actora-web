'use client'

import { useEffect } from 'react'

/**
 * PWA 注册组件: 在客户端挂载后注册 service worker。
 * 仅做注册,不做任何渲染。
 */
export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => {
          console.error('[PwaRegister] Service worker registration failed:', err)
        })
    }

    // 等待页面加载完成再注册,避免与首屏资源竞争
    window.addEventListener('load', register)
    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
