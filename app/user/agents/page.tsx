// ---------------------------------------------------------------------------
// app/user/agents/page.tsx — 开发者控制台（074）
// ---------------------------------------------------------------------------
// 一个 agent 一个视图，聚合：
//   · 护照（描述来源 / 端点 / 探活 / 声誉三态）       —— 064 / 066 / 071
//   · 最近调用回执（公开可回查）                      —— 065
//   · 收款地址（置空 = 撤回收款意图）                 —— 062 / 072
//   · 定价（按次单价即 402 实际报价）                 —— agentPricing
//   · Webhook 订阅（回执与端点状态事件）              —— 065 / 070
//
// 只做读 + 管理，不涉及资金；写操作由网关按 owner 校验，非 owner 会被 403。
// ---------------------------------------------------------------------------
'use client'

import { useState } from 'react'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Loader2, Search, ShieldCheck, Tag, Wallet } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { AgentPassport, AgentReceiptsCard } from '@/components/agent/AgentPassport'
import { AgentPayoutCard } from '@/components/agent/AgentPayoutCard'
import { AgentPublishCard } from '@/components/agent/AgentPublishCard'
import { AgentPricingCard } from '@/components/agent/AgentPricingCard'
import { AgentWebhooksCard } from '@/components/agent/AgentWebhooksCard'
import { AgentEndpointHealthCard } from '@/components/agent/AgentEndpointHealthCard'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useAgentDetail } from '@/hooks/aimarket/useAgentRegistry'
import { PUBLIC_CHAINS, type SubscriptionChainKey } from '@/lib/contract-addresses'
import { GATEWAY_URL } from '@/lib/gateway'

export default function AgentConsolePage() {
  const { t } = useTranslation()
  const { address } = useAccount()
  const { accessToken, isAuthenticated, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, {
    lazy: true,
  })

  const [chain, setChain] = useState<SubscriptionChainKey>(PUBLIC_CHAINS[0])
  const [agentIdInput, setAgentIdInput] = useState('')
  const [loaded, setLoaded] = useState<{ chain: SubscriptionChainKey; agentId: number } | null>(null)
  const [inputError, setInputError] = useState<string | null>(null)

  const { data: agent, isLoading } = useAgentDetail(loaded?.agentId ?? 0, loaded?.chain ?? '')

  const handleLoad = () => {
    const raw = agentIdInput.trim()
    const id = Number(raw)
    if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(id) || id === 0) {
      setInputError(t('agentConsole.invalidId'))
      return
    }
    setInputError(null)
    setLoaded({ chain, agentId: id })
  }

  const isOwner = Boolean(agent?.owner && address && agent.owner.toLowerCase() === address.toLowerCase())

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto py-8 px-6 space-y-6">
        <div>
          <h1 className="heading-md">{t('agentConsole.title')}</h1>
          <p className="body text-text-secondary mt-1">{t('agentConsole.subtitle')}</p>
        </div>

        {/* T7：owner 维度端点健康度（跨所有 agent，不需要先选 agent） */}
        <AgentEndpointHealthCard accessToken={accessToken} />

        {/* 选择 agent */}
        <div className="glass-card p-6 space-y-4">
          <div className="flex flex-wrap gap-3">
            <select
              value={chain}
              onChange={(e) => setChain(e.target.value as SubscriptionChainKey)}
              className="input text-sm"
            >
              {PUBLIC_CHAINS.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
            <input
              value={agentIdInput}
              onChange={(e) => setAgentIdInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleLoad()
              }}
              placeholder={t('agentConsole.agentIdPlaceholder')}
              className="input flex-1 min-w-[160px] font-mono text-sm"
            />
            <button onClick={handleLoad} disabled={!agentIdInput.trim()} className="btn-primary text-sm py-2">
              <Search className="w-4 h-4" /> {t('agentConsole.load')}
            </button>
          </div>
          {inputError && <p className="text-xs text-red-400">{inputError}</p>}
          {!loaded && <p className="text-xs text-text-muted">{t('agentConsole.idHint')}</p>}
        </div>

        {loaded && isLoading && (
          <div className="glass-card p-10 text-center text-text-muted">
            <Loader2 className="w-5 h-5 animate-spin mx-auto" />
          </div>
        )}

        {loaded && !isLoading && !agent && (
          <div className="glass-card p-10 text-center">
            <AlertCircle className="w-12 h-12 text-accent-purple/40 mx-auto mb-3" />
            <p className="body text-text-muted">{t('agentConsole.notFound')}</p>
          </div>
        )}

        {loaded && agent && (
          <>
            {!isAuthenticated && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-text-muted">{t('agentConsole.loginHint')}</p>
                <button
                  onClick={() => void authenticate()}
                  disabled={authLoading}
                  className="btn-secondary text-sm py-1.5"
                >
                  {authLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  {t('agentConsole.login')}
                </button>
              </div>
            )}

            {isAuthenticated && !isOwner && (
              <p className="text-xs text-yellow-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" /> {t('agentConsole.notOwnerHint')}
              </p>
            )}

            <AgentPassport
              chain={loaded.chain}
              agentId={loaded.agentId}
              owner={agent.owner}
              spec={agent.spec}
              endpoints={agent.endpoints}
              reputation={agent.reputation}
            />

            <div className="grid lg:grid-cols-2 gap-6">
              <AgentReceiptsCard chain={loaded.chain} agentId={loaded.agentId} limit={5} />

              <section className="glass-card p-6 space-y-4">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-accent-cyan" /> {t('agentPayout.title')}
                </h2>
                <AgentPayoutCard chain={loaded.chain} agentId={loaded.agentId} accessToken={accessToken} />
              </section>
            </div>

            <section className="glass-card p-6 space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Tag className="w-4 h-4 text-accent-purple" /> {t('agentPricing.title')}
              </h2>
              <p className="text-xs text-text-muted">{t('agentPricing.subtitle')}</p>
              <AgentPricingCard
                chain={loaded.chain}
                agentId={loaded.agentId}
                accessToken={accessToken}
              />
            </section>

            <AgentPublishCard chain={loaded.chain} agentId={loaded.agentId} />

            <AgentWebhooksCard
              accessToken={accessToken}
              chain={loaded.chain}
              agentId={loaded.agentId}
            />
          </>
        )}
      </div>
    </AppLayout>
  )
}
