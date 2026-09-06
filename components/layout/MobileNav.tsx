// components/layout/MobileNav.tsx — Mobile hamburger menu
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { Menu, X, Home, ShoppingBag, Sparkles, BarChart3, Terminal, MessageSquare, BookOpen, Briefcase, Brain } from 'lucide-react'

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const { t } = useTranslation()

  const navigation = [
    { name: t('header.home'), href: '/', icon: Home },
    { name: t('header.marketplace'), href: '/marketplace', icon: ShoppingBag },
    { name: t('header.agentPanel'), href: '/agent', icon: Brain },
    { name: t('header.studio'), href: '/studio', icon: Sparkles },
    { name: t('header.dashboard'), href: '/dashboard/agent', icon: BarChart3 },
    { name: t('header.business'), href: '/b', icon: Briefcase },
    { name: t('header.myChats'), href: '/user/chat', icon: MessageSquare },
    { name: t('header.a2aTasks'), href: '/a2a', icon: Terminal },
    { name: t('header.docs'), href: '/docs/sdk', icon: BookOpen },
  ]

  return (
    <div className="md:hidden">
      <button onClick={() => setOpen(true)} className="p-2 text-text-primary">
        <Menu className="w-5 h-5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-64 bg-bg border-r border-white/10 p-4 z-10">
            <div className="flex justify-between items-center mb-6">
              <span className="font-semibold text-sm">Actora</span>
              <button onClick={() => setOpen(false)} className="p-1.5"><X className="w-4 h-4" /></button>
            </div>
            <nav>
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
          </div>
        </div>
      )}
    </div>
  )
}
