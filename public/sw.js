/* Actora — PWA Service Worker
 * 离线缓存策略:
 *  - install: 预缓存核心资源（`/` 不带 cookie 抓取，保证是与钱包状态无关的通用 HTML）
 *  - 静态资源(同源、非导航 GET): cache-first,失败时回源并写入缓存
 *  - 导航请求: network-first,不写缓存（HTML 现在含钱包状态，缓存会串状态）,
 *    离线时回退到预缓存的通用首页
 *
 * 版本失效:
 *  - 注册 URL 由 PwaRegister 传入 ?v=<build id>，每次部署都会变化；
 *  - CACHE_NAME 基于该版本号，activate 时清理所有旧版本 cache；
 *  - 同一构建内重复注册（同 ?v=）不会产生新 cache。
 */
const SW_VERSION = new URL(self.location.href).searchParams.get('v') || 'v2'
const CACHE_NAME = `actora-cache-${SW_VERSION}`
const CACHE_PREFIX = 'actora-cache-'

const PRECACHE_URLS = [
  // 不带 cookie：页面 HTML 现在由 SSR 按 cookie 渲染钱包状态，缓存带状态的页面
  // 会导致离线回退时拿到另一份状态，进而触发水合不一致。
  new Request('/', { credentials: 'omit' }),
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

const STATIC_EXT_RE = /\.(?:css|js|mjs|png|jpe?g|gif|svg|webp|ico|avif|woff2?|ttf|eot|otf|json|webmanifest|txt)$/i

function isStaticRequest(request) {
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false
  if (request.mode === 'navigate') return false
  return STATIC_EXT_RE.test(url.pathname)
}

function cachePut(request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return
  const copy = response.clone()
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  // 导航请求: network-first,离线回退到预缓存的通用首页（不缓存导航响应本身）
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/'))
    )
    return
  }

  // 静态资源: cache-first
  if (isStaticRequest(request)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            cachePut(request, response)
            return response
          })
      )
    )
  }
})
