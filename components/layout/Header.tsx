'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Hexagon, Sparkles, ChevronDown, BookOpen, Briefcase } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { NetworkSwitcher } from '@/components/wallet/NetworkSwitcher'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { MobileNav } from '@/components/layout/MobileNav'

export function Header() {
  const { t } = useTranslation()
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)

  // 点击外部关闭「更多」下拉菜单
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  // 高频入口常驻导航；低频入口（Docs/Business）收进「更多」下拉，避免顶部栏拥挤
  const primaryNav = [
    { href: '/marketplace', label: t('header.marketplace') },
    { href: '/agent', label: t('header.agentPanel') },
    { href: '/studio', label: t('header.studio') },
    { href: '/dashboard/agent', label: t('header.dashboard') },
  ]
  const moreNav = [
    { href: '/docs/sdk', label: t('header.docs'), icon: BookOpen },
    { href: '/b', label: t('header.business'), icon: Briefcase },
  ]

  const navLinkClass = (href: string) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      pathname === href
        ? 'text-text-primary bg-white/5'
        : 'text-text-secondary hover:text-text-primary hover:bg-white/5'
    }`

  return (
    <header className="border-b border-white/5 bg-bg/80 backdrop-blur-xl sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Left: Logo + Nav（紧凑左侧对齐） */}
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center ring-1 ring-white/10">
                <Hexagon className="w-4.5 h-4.5 text-white" strokeWidth={2} />
              </div>
              <span className="text-lg font-bold tracking-tight text-text-primary group-hover:text-accent-purple transition-colors">Actora</span>
            </Link>
            <nav className="hidden md:flex items-center gap-1 lg:gap-1.5 ml-3">
              {primaryNav.map(n => (
                <Link key={n.href} href={n.href} className={navLinkClass(n.href)}>
                  {n.label}{n.href === '/studio' && <Sparkles className="w-3 h-3 inline ml-1 text-accent-purple" />}
                </Link>
              ))}
              {/* 更多（Docs / Business） */}
              <div className="relative" ref={moreRef}>
                <button
                  onClick={() => setMoreOpen(v => !v)}
                  className={`flex items-center gap-1 ${navLinkClass('__more')}`}
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                >
                  {t('header.more')}
                  <ChevronDown className={`w-3 h-3 text-text-muted transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
                </button>
                {moreOpen && (
                  <div className="absolute left-0 top-full mt-2 w-44 py-1 bg-bg-elevated border border-white/10 rounded-xl shadow-xl z-50">
                    {moreNav.map(n => (
                      <Link
                        key={n.href}
                        href={n.href}
                        onClick={() => setMoreOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 text-xs text-text-secondary hover:text-text-primary hover:bg-white/5 transition-colors"
                      >
                        <n.icon className="w-3.5 h-3.5 text-text-muted" /> {n.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* Right: Wallet + Language + Mobile Nav */}
          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-3">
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
