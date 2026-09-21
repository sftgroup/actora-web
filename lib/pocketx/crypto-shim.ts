// ---------------------------------------------------------------------------
// Actora — 浏览器安全 node:crypto shim
// ---------------------------------------------------------------------------
// @0xinfrax/aa-sdk 的 session-store.js 构建期引用了 node:crypto（randomBytes），
// 仅用于 session-key 生成（浏览器端不使用）。此处用 Web Crypto 提供同形实现，
// 供 next.config.js 客户端构建 alias（node:crypto → 本文件）。
// ---------------------------------------------------------------------------

/** 生成 size 字节随机数（Web Crypto 实现，与 node:crypto.randomBytes 同形） */
export function randomBytes(size: number): Uint8Array {
  const buf = new Uint8Array(size)
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf)
  } else {
    // 极端旧环境兜底（几乎不会触发）
    for (let i = 0; i < size; i++) {
      buf[i] = Math.floor(Math.random() * 256)
    }
  }
  return buf
}

const cryptoShim = { randomBytes }

export default cryptoShim
