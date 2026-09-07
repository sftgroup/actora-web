'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import {
  ShoppingBag, Brain, BarChart3, Users,
  Zap, Settings, ChevronLeft, ChevronRight, Sparkles, Terminal, MessageSquare, Wallet, BookOpen, Briefcase,
} from 'lucide-react'
import { WalletStatus } from '@/components/wallet/WalletStatus'

export function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const pathname = usePathname()
  const { t } = useTranslation()

  const navigation = [
    { name: t('sidebar.marketplace'), href: '/marketplace', icon: ShoppingBag },
    { name: t('sidebar.agent'), href: '/agent', icon: Brain },
    { name: t('sidebar.studio'), href: '/studio', icon: Sparkles, highlight: true },
    { name: t('sidebar.dashboard'), href: '/dashboard/agent', icon: BarChart3, description: t('sidebar.dashboardDesc') },
    { name: t('sidebar.chat'), href: '/user/chat', icon: MessageSquare, description: t('sidebar.chatDesc') },
    { name: t('sidebar.a2a'), href: '/a2a', icon: Terminal, description: t('sidebar.a2aDesc') },
    { name: t('sidebar.agentWallets'), href: '/user/agent-wallets', icon: Wallet, description: t('sidebar.agentWalletsDesc') },
    { name: t('sidebar.docs'), href: '/docs/sdk', icon: BookOpen },
    { name: t('sidebar.business'), href: '/b', icon: Briefcase },
  ]

  return (
    <aside className={`
      border-r border-white/5 bg-bg/80 transition-all duration-300
      ${isCollapsed ? 'w-16' : 'w-60'}
      hidden md:block
    `}>
      <div className="flex flex-col h-full">
        <div className="flex justify-end p-4 border-b border-white/5">
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-1.5 text-text-muted hover:text-text-primary hover:bg-white/5 rounded-lg transition-colors"
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3">
          <ul className="space-y-1">
            {navigation.map((item) => {
              const isActive = pathname === item.href
              const Icon = item.icon

              return (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    className={`
                      flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all text-sm
                      ${isActive
                        ? 'bg-accent-purple/10 text-accent-purple ring-1 ring-accent-purple/20'
                        : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
                      }
                      ${item.highlight && !isActive ? 'text-accent-purple' : ''}
                    `}
                    title={isCollapsed ? item.name : undefined}
                  >
                    <Icon className="w-4.5 h-4.5 flex-shrink-0" />
                    {!isCollapsed && (
                      <div className="flex flex-col">
                        <span className="font-medium">{item.name}</span>
                        {item.description && (
                          <span className="text-[11px] text-text-muted mt-0.5">{item.description}</span>
                        )}
                      </div>
                    )}
                    {item.highlight && !isCollapsed && (
                      <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded-md bg-accent-purple/20 text-accent-purple font-medium">NEW</span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        {!isCollapsed && (
          <div className="p-3 border-t border-white/5">
            <div className="bg-white/3 rounded-lg p-3">
              <WalletStatus />
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
