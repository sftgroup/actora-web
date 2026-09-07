// app/agent/page.tsx — Actora 桌面端 Agent 面板（C-5）
// ---------------------------------------------------------------------------
// 定位：纯 Agent 管理 + 工具使用。面板聚合 市场 / 我的 Agent / 对话 / 定时任务 /
// 订阅 五大板块；钱包仅作为底层支付基础设施（入口收敛到「Agent 钱包」），
// 不作为独立 Web3 产品呈现。
// ---------------------------------------------------------------------------
'use client'

import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import { useSessionHistory } from '@/hooks/user/useSessionHistory'
import { useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { useSchedules } from '@/hooks/user/useSchedules'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL } from '@/lib/gateway'
import MarketTab from '@/components/agent-panel/MarketTab'
import MyAgentsTab from '@/components/agent-panel/MyAgentsTab'
import ChatTab from '@/components/agent-panel/ChatTab'
import SchedulesTab from '@/components/agent-panel/SchedulesTab'
import SubscriptionsTab from '@/components/agent-panel/SubscriptionsTab'
import {
  ShoppingBag, Brain, MessageSquare, CalendarClock, CreditCard, Wallet,
  Plus, Hexagon,
} from 'lucide-react'

type PanelTab = 'market' | 'my' | 'chat' | 'schedules' | 'subscriptions'

export default function AgentPanelPage() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const { accessToken } = useGatewayAuth(GATEWAY_URL)
  const [tab, setTab] = useState<PanelTab>('market')

  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const { sessions, isLoading: loadingSessions } = useSessionHistory(20)
  const { subscriptions, isLoading: loadingSubs, processPayment, cancelSubscription, refetch: refetchSubs } = useUserSubscriptions()
  const { schedules, loading: loadingSchedules, error: schedulesError, create: createSchedule, toggle: toggleSchedule, remove: removeSchedule } = useSchedules(accessToken)

  const myAgents = allAgents.filter(a => myAgentIds.has(a.id))
  const agentName = (id: number | null) => {
    const a = allAgents.find(x => x.id === id)
    return a?.metadata?.name || (id ? `Agent #${id}` : '—')
  }

  const tabs: { key: PanelTab; label: string; icon: typeof ShoppingBag }[] = [
    { key: 'market', label: t('agentPage.tabMarket'), icon: ShoppingBag },
    { key: 'my', label: t('agentPage.tabMyAgents'), icon: Brain },
    { key: 'chat', label: t('agentPage.tabChat'), icon: MessageSquare },
    { key: 'schedules', label: t('agentPage.tabSchedules'), icon: CalendarClock },
    { key: 'subscriptions', label: t('agentPage.tabSubscriptions'), icon: CreditCard },
  ]

  return (
    <div className="min-h-screen flex">
      {/* ── 左栏 ── */}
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
          {tabs.map(t => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                  active
                    ? 'bg-accent-purple/10 text-accent-purple ring-1 ring-accent-purple/20 font-medium'
                    : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
                }`}
              >
                <t.icon className="w-4 h-4 flex-shrink-0" />
                {t.label}
              </button>
            )
          })}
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

      {/* ── 主内容 ── */}
      <main className="flex-1 p-6 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          {/* 头部 */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="heading-md">{tabs.find(t => t.key === tab)?.label}</h1>
              <p className="text-sm text-text-secondary mt-0.5">
                {isConnected ? t('agentPage.manageDesc') : t('agentPage.manageDescConnect')}
              </p>
            </div>
            {tab === 'my' && (
              <Link href="/studio" className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> {t('agentPage.createAgent')}</Link>
            )}
            {tab === 'chat' && (
              <Link href="/user/chat" className="btn-primary text-sm py-2"><MessageSquare className="w-4 h-4" /> {t('agentPage.newChat')}</Link>
            )}
            {tab === 'schedules' && (
              <Link href="/user/schedules" className="btn-primary text-sm py-2"><Plus className="w-4 h-4" /> {t('agentPage.newSchedule')}</Link>
            )}
          </div>

          {tab === 'market' && <MarketTab agents={allAgents} loading={loadingAgents} />}
          {tab === 'my' && <MyAgentsTab agents={myAgents} loading={loadingAgents} />}
          {tab === 'chat' && (
            <ChatTab sessions={sessions} loading={loadingSessions} agentName={agentName} accessToken={accessToken} agents={myAgents} />
          )}
          {tab === 'schedules' && (
            <SchedulesTab
              schedules={schedules}
              loading={loadingSchedules}
              error={schedulesError}
              agentName={agentName}
              agents={myAgents}
              create={createSchedule}
              toggle={toggleSchedule}
              remove={removeSchedule}
            />
          )}
          {tab === 'subscriptions' && (
            <SubscriptionsTab
              subscriptions={subscriptions}
              loading={loadingSubs}
              agentName={agentName}
              walletConnected={isConnected}
              processPayment={processPayment}
              cancelSubscription={cancelSubscription}
              refetch={refetchSubs}
            />
          )}
        </div>
      </main>
    </div>
  )
}
