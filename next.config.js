const path = require('path')

/** @type {import('next').NextConfig} */
// 代码审查 D1：已移除 typescript.ignoreBuildErrors / eslint.ignoreDuringBuilds
// 历史豁免（@x402/* 类型解析问题已不存在，typecheck 零错误），恢复构建期检查。
const nextConfig = {
  output: 'standalone',
  experimental: {
    workerThreads: false,
    cpus: 1,
  },
  webpack: (config, { isServer, webpack }) => {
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
    // PocketX aa-sdk 的 session-store 引用 node:crypto（仅 session-key 用，浏览器不使用）。
    // resolve.alias 对 node: scheme 不生效（UnhandledSchemeError），须在模块解析层
    // 用 NormalModuleReplacementPlugin 重写为 Web Crypto shim。
    if (!isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /^node:crypto$/,
          path.join(__dirname, 'lib/pocketx/crypto-shim.ts')
        )
      )
    }
    return config
  },
  // P2 #16: Studio route split — redirect /studio to /studio/basics
  async redirects() {
    return [
      { source: '/studio', destination: '/studio/basics', permanent: false },
    ]
  },
}

module.exports = nextConfig
