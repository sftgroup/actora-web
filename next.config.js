/** @type {import('next').NextConfig} */
// 代码审查 D1：已移除 typescript.ignoreBuildErrors / eslint.ignoreDuringBuilds
// 历史豁免（@x402/* 类型解析问题已不存在，typecheck 零错误），恢复构建期检查。
// B6：移除 output: 'standalone' —— 生产以 `next start -p 3100` 启动（pm2 actora-frontend，
// 见 DEPLOYMENT.md §2.2/§3.1），standalone 只产出未被使用的 .next/standalone，
// 且会让 next 每次启动打印 "next start" does not work with "output: standalone"。

// Service Worker 版本失效：构建时生成唯一 build id（每次部署/重启 dev 都会变），
// PwaRegister 以 /sw.js?v=<id> 注册，sw.js 据此派生 cache 名；新 SW activate 时清理旧 cache。
const buildId = process.env.NEXT_PUBLIC_BUILD_ID || `${Date.now()}`

const nextConfig = {
  generateBuildId: () => buildId,
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  // 安全：全仓 0 处 next/image，关闭图片优化器，消除其解码/远程抓取攻击面
  images: { unoptimized: true },
  experimental: {
    workerThreads: false,
    cpus: 1,
  },
  webpack: (config) => {
    // Ignore missing @x402/* sub-dependencies (Solana SVM) pulled by @coinbase/cdp-sdk
    config.resolve.alias = {
      ...config.resolve.alias,
      '@x402/evm': false,
      '@x402/svm': false,
    }
    config.resolve.fallback = {
      ...config.resolve.fallback,
      '@x402/evm': false,
      '@x402/svm': false,
    }
    return config
  },
  // P2 #16: Studio route split — redirect /studio to /studio/basics
  async redirects() {
    return [
      { source: '/studio', destination: '/studio/basics', permanent: false },
      // 文档入口：/docs 无独立首页，统一先落到 SDK 文档（页内可切换 MCP）
      { source: '/docs', destination: '/docs/sdk', permanent: false },
    ]
  },
  // sw.js 必须每次回源校验，避免浏览器 HTTP 缓存拖慢新版本生效
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
