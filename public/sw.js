/* Actora — PWA Service Worker
 * 离线缓存策略:
 *  - install: 预缓存核心资源
 *  - 静态资源(同源、非导航 GET): cache-first,失败时回源并写入缓存
 *  - 导航请求: network-first,离线时回退到缓存,最后回退到预缓存的首页
 */
const CACHE_NAME = 'actora-cache-v1'

const PRECACHE_URLS = [
  '/',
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
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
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

  // 导航请求: network-first,离线回退到缓存(最后回退首页)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          cachePut(request, response)
          return response
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match('/'))
        )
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
