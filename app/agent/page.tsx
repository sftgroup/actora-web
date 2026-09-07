// app/agent/page.tsx — Actora 桌面端 Agent 面板（C-5）
// ---------------------------------------------------------------------------
// 定位：纯 Agent 管理 + 工具使用的工作台入口。各板块内容已拆分至独立页面
// （/marketplace /user/agents /user/chat /user/schedules /user/subscriptions），
// 本页仅聚合入口卡片；钱包仅作为底层支付基础设施（入口收敛到「Agent 钱包」）。
// ---------------------------------------------------------------------------
'use client'

import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import {
  ShoppingBag, Brain, MessageSquare, CalendarClock, CreditCard,
  Wallet, Hexagon, ArrowUpRight,
} from 'lucide-react'
import { WalletConnect } from '@/components/wallet/WalletConnect'

export default function AgentPanelPage() {
  const { t } = useTranslation()

  const sections = [
    { href: '/marketplace', label: t('agentPage.tabMarket'), desc: t('agentPage.sectionMarketDesc'), icon: ShoppingBag },
    { href: '/user/agents', label: t('agentPage.tabMyAgents'), desc: t('agentPage.sectionMyDesc'), icon: Brain },
    { href: '/user/chat', label: t('agentPage.tabChat'), desc: t('agentPage.sectionChatDesc'), icon: MessageSquare },
    { href: '/user/schedules', label: t('agentPage.tabSchedules'), desc: t('agentPage.sectionSchedulesDesc'), icon: CalendarClock },
    { href: '/user/subscriptions', label: t('agentPage.tabSubscriptions'), desc: t('agentPage.sectionSubsDesc'), icon: CreditCard },
  ]

  return (
    <div className="min-h-screen flex">
      {/* ── 左栏：品牌 + 板块入口 ── */}
      <aside className="w-56 border-r border-white/5 bg-bg/80 flex flex-col shrink-0">
        <div className="p-4 border-b border-white/5">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center ring-1 ring-white/10">
              <Hexagon className="w-4 h-4 text-white" strokeWidth={2} />
            </div>
            <div>
              <div className="text-sm font-bold text-text-primary group-hover:text-accent-purple transition-colors">Actora</div>
              <div className="text-[10px] text-text-muted">{t('agentPage.brandSubtitle')}</div>
            </div>
          </Link>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {sections.map(s => (
            <Link
              key={s.href}
              href={s.href}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-secondary hover:bg-white/5 hover:text-text-primary transition-all"
            >
              <s.icon className="w-4 h-4 flex-shrink-0" />
              {s.label}
              <ArrowUpRight className="w-3 h-3 ml-auto text-text-muted" />
            </Link>
          ))}
          <Link
            href="/user/agent-wallets"
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-secondary hover:bg-white/5 hover:text-text-primary transition-all"
          >
            <Wallet className="w-4 h-4 flex-shrink-0" />
            {t('agentPage.walletLink')}
          </Link>
        </nav>
        <div className="p-3 border-t border-white/5 space-y-2">
          <div className="flex items-center justify-center"><WalletConnect /></div>
          <Link href="/" className="block text-center text-[11px] text-text-muted hover:text-text-secondary transition-colors">
            {t('agentPage.openFullSite')}
          </Link>
        </div>
      </aside>

      {/* ── 主内容：板块入口卡片 ── */}
      <main className="flex-1 p-6 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          <div className="mb-6">
            <h1 className="heading-md">{t('agentPage.brandSubtitle')}</h1>
            <p className="text-sm text-text-secondary mt-0.5">{t('agentPage.manageDesc')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {sections.map(s => (
              <Link
                key={s.href}
                href={s.href}
                className="group glass-card p-5 rounded-xl hover:bg-white/5 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-lg bg-accent-purple/10 ring-1 ring-accent-purple/20 flex items-center justify-center">
                    <s.icon className="w-5 h-5 text-accent-purple" />
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-text-muted group-hover:text-accent-purple transition-colors" />
                </div>
                <div className="mt-3 font-medium text-text-primary">{s.label}</div>
                <div className="text-xs text-text-muted mt-1">{s.desc}</div>
              </Link>
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}
