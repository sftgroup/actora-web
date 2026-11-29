import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import './globals.css'
import { CustomWagmiProvider } from '@/components/providers/WagmiProvider'
import { AuthProvider } from '@/components/providers/AuthProvider'
import { I18nProvider } from '@/components/providers/I18nProvider'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { PwaRegister } from '@/components/PwaRegister'

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_APP_NAME || 'Actora — Decentralized AI Agent Platform',
  description: 'Mint, trade, and use AI Agents on-chain. E2E encrypted, subscription-gated. Build once, earn forever.',
  keywords: ['AI Agent', 'blockchain', 'decentralized', 'E2E encryption', 'Actora', 'Web3', 'subscription'],
  authors: [{ name: 'Actora Team' }],
  robots: { index: true, follow: true },
  manifest: '/manifest.webmanifest',
  icons: {
    apple: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  openGraph: {
    title: 'Actora — Decentralized AI Agent Platform',
    description: 'Mint, trade, and use AI Agents on-chain. E2E encrypted.',
    type: 'website',
    siteName: 'Actora',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Actora — Decentralized AI Agent Platform',
    description: 'Mint, trade, and use AI Agents on-chain.',
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0a0f',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // 读 cookie 会把路由转为动态渲染：服务端必须拿到上一份钱包状态，才能让首屏
  // HTML 与客户端一致（否则回访用户会命中 React #425 / #418 / #423）。
  // Next 15：headers() 改为异步 API。
  const cookie = (await headers()).get('cookie')
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased">
        <PwaRegister />
        <I18nProvider>
          <CustomWagmiProvider cookie={cookie}>
            <AuthProvider>
              <ErrorBoundary>
                {children}
              </ErrorBoundary>
            </AuthProvider>
          </CustomWagmiProvider>
        </I18nProvider>
      </body>
    </html>
  )
}
