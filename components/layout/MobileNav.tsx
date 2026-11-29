// components/layout/MobileNav.tsx — Mobile hamburger menu
'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { Menu, X, ShoppingBag, Sparkles, BarChart3, MessageSquare, BookOpen, CreditCard, Bot, Tag } from 'lucide-react'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { NetworkSwitcher } from '@/components/wallet/NetworkSwitcher'

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const { t } = useTranslation()

  const navigation = [
    { name: t('header.marketplace'), href: '/marketplace', icon: ShoppingBag },
    { name: t('header.studio'), href: '/studio', icon: Sparkles },
    { name: t('sidebar.agent'), href: '/user/agents', icon: Bot },
    { name: t('header.dashboard'), href: '/user/dashboard', icon: BarChart3 },
    { name: t('header.billing'), href: '/user/billing', icon: CreditCard },
    { name: t('header.plans'), href: '/plans', icon: Tag },
    { name: t('header.myChats'), href: '/user/chat', icon: MessageSquare },
    { name: t('header.docs'), href: '/docs/sdk', icon: BookOpen },
  ]

  return (
    <div className="md:hidden">
      <button onClick={() => setOpen(true)} className="p-2 text-text-primary">
        <Menu className="w-5 h-5" />
      </button>

      {/* Portal 到 body：Header 的 backdrop-blur 会成为 fixed 定位的包含块，
          直接放在 header 内会让抽屉只有 header 高度 */}
      {open && createPortal(
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-bg border-r border-white/10 p-4 z-10 flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <span className="font-semibold text-sm">Actora</span>
              <button onClick={() => setOpen(false)} className="p-1.5"><X className="w-4 h-4" /></button>
            </div>
            {/* 移动端专属：钱包连接 / 切链 / 切语言（桌面端在 Header 右侧） */}
            <div className="mb-4">
              <WalletConnect />
            </div>
            <nav className="flex-1 overflow-y-auto">
              <ul className="space-y-1">
                {navigation.map(item => {
                  const isActive = pathname === item.href
                  return (
                    <li key={item.name}>
                      <Link href={item.href} onClick={() => setOpen(false)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm ${
                          isActive ? 'bg-accent-purple/10 text-accent-purple' : 'text-text-secondary hover:bg-white/5'
                        }`}>
                        <item.icon className="w-4 h-4" /> {item.name}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </nav>
            <div className="mt-4 pt-4 border-t border-white/10 flex items-center gap-2 flex-wrap">
              <LanguageSwitcher />
              <NetworkSwitcher />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
