'use client'

import Link from 'next/link'
import { Hexagon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { NetworkSwitcher } from '@/components/wallet/NetworkSwitcher'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { MobileNav } from '@/components/layout/MobileNav'

export function Header() {
  const { t } = useTranslation()
  return (
    <header className="border-b border-white/5 bg-bg/95 backdrop-blur-xl sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Left: Logo（导航菜单已并入侧边栏） */}
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center ring-1 ring-white/10">
              <Hexagon className="w-4.5 h-4.5 text-white" strokeWidth={2} />
            </div>
            <span className="text-lg font-bold tracking-tight text-text-primary group-hover:text-accent-purple transition-colors">Actora</span>
          </Link>

          {/* Right: Wallet + Language + Mobile Nav */}
          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-3">
              <Link
                href="/plans"
                className="text-sm text-accent-cyan border border-accent-cyan/25 bg-accent-cyan/5 hover:bg-accent-cyan/10 rounded-lg px-3 py-1.5 transition-colors"
              >
                {t('header.plans')}
              </Link>
              <LanguageSwitcher />
              <NetworkSwitcher />
              <WalletConnect />
            </div>
            <MobileNav />
          </div>
        </div>
      </div>
    </header>
  )
}
