// ---------------------------------------------------------------------------
// app/user/agents/page.tsx — 开发者控制台（074）
// ---------------------------------------------------------------------------
// 一个 agent 一个视图，聚合：
//   · 护照（描述来源 / 端点 / 探活 / 声誉三态）       —— 064 / 066 / 071
//   · 最近调用回执（公开可回查）                      —— 065
//   · 收款地址（置空 = 撤回收款意图）                 —— 062 / 072
//   · 平台模型兜底（无 BYOK 时由平台执行）            —— P6
//   · 定价（按次单价即 402 实际报价）                 —— agentPricing
//   · Webhook 订阅（回执与端点状态事件）              —— 065 / 070
//
// 只做读 + 管理，不涉及资金；写操作由网关按 owner 校验，非 owner 会被 403。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Cpu, Loader2, Search, ShieldCheck, Tag, Wallet } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { AgentPassport, AgentReceiptsCard } from '@/components/agent/AgentPassport'
import { AgentPayoutCard } from '@/components/agent/AgentPayoutCard'
import { AgentPlatformLlmCard } from '@/components/agent/AgentPlatformLlmCard'
import { AgentPublishCard } from '@/components/agent/AgentPublishCard'
import { AgentPricingCard } from '@/components/agent/AgentPricingCard'
import { AgentWebhooksCard } from '@/components/agent/AgentWebhooksCard'
import { AgentEndpointHealthCard } from '@/components/agent/AgentEndpointHealthCard'
import { InvalidChainNotice } from '@/components/chain/InvalidChainNotice'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useAgentDetail } from '@/hooks/aimarket/useAgentRegistry'
import { PUBLIC_CHAINS, parseChainParam, type SubscriptionChainKey } from '@/lib/chains'
import { GATEWAY_URL } from '@/lib/gateway'

/** 控制台可管理的 Agent：三条市场链 + 平台库（central，负 ID）。 */
type ConsoleChain = SubscriptionChainKey | 'central'
const CONSOLE_CHAINS: readonly ConsoleChain[] = ['central', ...PUBLIC_CHAINS]

/** 严格解析控制台链参数；central 专指平台库里的中心化 Agent（负 ID）。 */
function parseConsoleChain(v: unknown): ConsoleChain | null {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'central') return 'central'
  return parseChainParam(s)
}

/** 链与 ID 必须匹配：central 用负 ID，链上用正整数 ID。 */
function idMatchesChain(chain: ConsoleChain, raw: string): boolean {
  if (chain === 'central') return /^-\d+$/.test(raw) && Number(raw) < 0
  return /^\d+$/.test(raw) && Number(raw) > 0
}

export default function AgentConsolePage() {
  const { t } = useTranslation()
  const { address } = useAccount()
  const { accessToken, isAuthenticated, isLoading: authLoading, authenticate } = useGatewayAuth(GATEWAY_URL, {
    lazy: true,
  })

  const searchParams = useSearchParams()

  const [chain, setChain] = useState<ConsoleChain>(PUBLIC_CHAINS[0])
  const [agentIdInput, setAgentIdInput] = useState('')
  const [loaded, setLoaded] = useState<{ chain: ConsoleChain; agentId: number } | null>(null)
  const [inputError, setInputError] = useState<string | null>(null)

  // URL 里的 chain 非法时直接终止（I3：不静默回退），且不加载任何数据。
  const rawChainParam = searchParams.get('chain')
  const invalidChain = rawChainParam && !parseConsoleChain(rawChainParam) ? rawChainParam : null

  // 深链：发布成功页 / 外部文档跳转过来时带 `?chain=base&agentId=1185330`，直接加载该 agent。
  // 非法 chain 显式报错、不猜测（设计文档 I3）；effect 依赖 searchParams，手动换 agent 后不会被覆盖。
  useEffect(() => {
    const q = new URLSearchParams(searchParams.toString())
    const rawChain = q.get('chain')
    const rawAgentId = (q.get('agentId') ?? '').trim()
    if (!rawChain && !rawAgentId) return

    const parsedChain = rawChain ? parseConsoleChain(rawChain) : null
    // 非法链由 InvalidChainNotice 统一展示，这里不再重复写错误文案。
    if (rawChain && !parsedChain) return
    const targetChain: ConsoleChain = parsedChain ?? PUBLIC_CHAINS[0]
    if (parsedChain) setChain(parsedChain)

    if (!rawAgentId) {
      setInputError(null)
      return
    }
    if (!idMatchesChain(targetChain, rawAgentId)) {
      setInputError(t('agentConsole.invalidIdForChain', { chain: targetChain }))
      return
    }
    const id = Number(rawAgentId)
    if (!Number.isSafeInteger(id)) return
    setInputError(null)
    setAgentIdInput(rawAgentId)
    setLoaded({ chain: targetChain, agentId: id })
  }, [searchParams, t])

  const { data: agent, isLoading } = useAgentDetail(loaded?.agentId ?? 0, loaded?.chain ?? '')

  const handleLoad = () => {
    const raw = agentIdInput.trim()
    if (!idMatchesChain(chain, raw)) {
      setInputError(t('agentConsole.invalidIdForChain', { chain }))
      return
    }
    const id = Number(raw)
    if (!Number.isSafeInteger(id)) {
      setInputError(t('agentConsole.invalidId'))
      return
    }
    setInputError(null)
    setLoaded({ chain, agentId: id })
  }

  const isOwner = Boolean(agent?.owner && address && agent.owner.toLowerCase() === address.toLowerCase())

  if (invalidChain) {
    return (
      <AppLayout>
        <InvalidChainNotice raw={invalidChain} basePath="/user/agents" />
      </AppLayout>
    )
  }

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
              onChange={(e) => setChain(e.target.value as ConsoleChain)}
              className="input text-sm"
            >
              {CONSOLE_CHAINS.map((c) => (
                <option key={c} value={c}>
                  {c === 'central' ? t('agentConsole.chainCentral') : c.toUpperCase()}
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
                <Cpu className="w-4 h-4 text-accent-cyan" /> {t('agentPlatformLlm.title')}
              </h2>
              <p className="text-xs text-text-muted">{t('agentPlatformLlm.subtitle')}</p>
              <AgentPlatformLlmCard
                chain={loaded.chain}
                agentId={loaded.agentId}
                accessToken={accessToken}
              />
            </section>

            <section className="glass-card p-6 space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Tag className="w-4 h-4 text-accent-purple" /> {t('agentPricing.title')}
              </h2>
              <p className="text-xs text-text-muted">
                {t(loaded.chain === 'base' ? 'agentPricing.subtitle' : 'agentPricing.subtitleNonBase')}
              </p>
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
