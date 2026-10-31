// ---------------------------------------------------------------------------
// Actora Frontend — 中间件：挡掉 Server Action 探测流量
// ---------------------------------------------------------------------------
// 本应用**不使用 Server Actions**（全仓无 'use server'，所有写操作都走网关 HTTP API），
// 但互联网扫描器会带 `Next-Action` 头 POST 页面路径。Next 14.0.3 无法关闭 Server Actions，
// 于是每次探测都把它当 Server Action 处理，往 stderr 打噪声：
//   Missing `origin` header from a forwarded Server Actions request.
//   Failed to find Server Action "x". This request might be from an older or newer deployment.
// 其中一部分还会让 Next 把 `null` 当错误对象丢进自己的错误上报路径（编译产物
// app-page.runtime.prod.js:14:917 的 `message: e.message`），抛出：
//   TypeError: Cannot read properties of null (reading 'message')
// 生产日志里这三类合计数百行，会把真实错误淹没。
//
// 判定依据就是请求头本身：Next 只按 `Next-Action` 头是否存在来识别 Server Action
// （见 next/dist/server/app-render/action-handler.js 的 getServerActionRequestMetadata），
// 因此在这里直接返回 400 即可让噪声与 500 一并消失，且对真实用户零影响 ——
// 没有任何真实流量会带这个头。
//
// ⚠️ 将来若真的引入 Server Actions，必须删除本中间件。
// ---------------------------------------------------------------------------
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(request: NextRequest) {
  // `/b` 已并入 `/user/billing`（2026-10-31 删除 business 面板）；老书签/外链用 302 兜底。
  if (request.nextUrl.pathname === '/b' || request.nextUrl.pathname === '/b/') {
    return NextResponse.redirect(new URL('/user/billing', request.url), 302)
  }

  if (request.headers.get('next-action')) {
    return new NextResponse('Server Actions are not used by this application.', {
      status: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  return NextResponse.next()
}

// 覆盖所有页面 / RSC 路径（扫描器会打任意路径），仅排除静态资源，避免给它们增加无谓开销。
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
