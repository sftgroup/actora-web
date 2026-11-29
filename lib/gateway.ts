// ---------------------------------------------------------------------------
// Actora — Unified Gateway client
// ---------------------------------------------------------------------------
// Single source of truth for the Gateway base URL and authenticated fetches.
// All frontend Gateway access should import from here instead of reading
// NEXT_PUBLIC_ACTORA_GATEWAY_URL directly.
// ---------------------------------------------------------------------------

const RAW_GATEWAY_URL = process.env.NEXT_PUBLIC_ACTORA_GATEWAY_URL || ''

/** Canonical Gateway base URL — falls back to the default local Gateway. */
export const GATEWAY_URL = RAW_GATEWAY_URL || 'http://localhost:3090'

/**
 * Gateway base URL as configured ('' when unset). Use at feature-detect call
 * sites that must distinguish "configured" from "offline / not configured".
 */
export const GATEWAY_URL_OPTIONAL = RAW_GATEWAY_URL

/** Fetch helper bound to the Gateway base URL (path must not include the origin). */
export function gatewayFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = path.startsWith('/') ? path : `/${path}`
  return fetch(`${GATEWAY_URL}${url}`, init)
}

/** Options accepted by {@link gatewayFetchAuthed}. */
interface GatewayFetchOptions {
  method?: string
  /** Gateway JWT; when truthy adds `Authorization: Bearer <token>`. */
  token?: string | null
  /** Extra request headers (merged as-is). */
  headers?: Record<string, string>
  /** Plain-object body → `JSON.stringify` + `Content-Type: application/json`. */
  body?: unknown
  signal?: AbortSignal
  cache?: RequestCache
  credentials?: RequestCredentials
}

const RAW_BODY_TYPES = [FormData, URLSearchParams, Blob, ArrayBuffer] as const

function isRawBody(body: unknown): body is BodyInit {
  if (typeof body === 'string') return true
  return RAW_BODY_TYPES.some((t) => body instanceof t)
}

/**
 * 带身份的 GET 串行队列。
 *
 * 免费套餐的租户并发上限是 1（`maxConcurrent`）。一个页面同时挂载多张卡片时会
 * 并发发起多个 authed GET，直接撞出 429「Too many concurrent requests」。
 * 这里把 authed GET 排队执行（不合并、不丢弃），从根本上避免并发冲突。
 */
let authedGetTail: Promise<unknown> = Promise.resolve()

function enqueueAuthedGet<T>(run: () => Promise<T>): Promise<T> {
  const next = authedGetTail.then(run, run)
  authedGetTail = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

/**
 * Gateway fetch with unified bearer auth + JSON body handling, bound to the
 * canonical {@link GATEWAY_URL}. Error handling is deliberately left to the
 * caller so each call site keeps its exact ok/throw/undefined semantics.
 */
export function gatewayFetchAuthed(path: string, opts: GatewayFetchOptions = {}): Promise<Response> {
  const { method, token, headers, body, signal, cache, credentials } = opts
  const mergedHeaders: Record<string, string> = { ...(headers ?? {}) }
  if (token) mergedHeaders['Authorization'] = `Bearer ${token}`

  let payload: BodyInit | undefined
  if (body !== undefined && body !== null) {
    if (isRawBody(body)) {
      payload = body
    } else {
      if (!('Content-Type' in mergedHeaders)) mergedHeaders['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
  }

  const url = path.startsWith('/') ? path : `/${path}`
  const send = () =>
    fetch(`${GATEWAY_URL}${url}`, {
      method,
      headers: mergedHeaders,
      body: payload,
      signal,
      cache,
      credentials,
    })

  const isRead = !method || method.toUpperCase() === 'GET'
  return isRead && token ? enqueueAuthedGet(send) : send()
}
