// ---------------------------------------------------------------------------
// Actora — 一源多发物料卡（075）
// ---------------------------------------------------------------------------
// 单一描述源（agent_specs）+ 单一端点源（agent_endpoints）翻译成 7 个渠道物料。
//
// 平台**不代发**：这里只做「展示 + 复制」，开发者自行粘贴到目标平台。
// blocked 的渠道显示缺什么（没 A2A 端点 / 没 MCP 端点 / 没收款地址）。
// ---------------------------------------------------------------------------
'use client'

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Copy, Loader2, PackageOpen } from 'lucide-react'
import { useAgentPublish, type PublishTarget } from '@/hooks/useAgentPublish'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

const REASON_KEYS: Record<string, string> = {
  NO_A2A_ENDPOINT: 'agentPublish.reasonNoA2a',
  NO_MCP_ENDPOINT: 'agentPublish.reasonNoMcp',
  NO_PAYOUT_ADDRESS: 'agentPublish.reasonNoPayout',
}

function TargetRow({ target }: { target: PublishTarget }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(target.artifact, null, 2))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const ready = target.status === 'ready'

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{target.label}</span>
          <span className="text-[10px] uppercase tracking-wide text-text-muted">
            {t(target.mode === 'auto' ? 'agentPublish.modeAuto' : 'agentPublish.modeManual')}
          </span>
        </div>
        {ready ? (
          <span className="text-[11px] text-green-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {t('agentPublish.ready')}
          </span>
        ) : (
          <span className="text-[11px] text-yellow-400 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            {t(REASON_KEYS[target.reason ?? ''] ?? 'agentPublish.blocked')}
          </span>
        )}
      </div>

      <p className="text-xs text-text-muted">{target.notes}</p>

      {ready && (
        <>
          <pre className="text-[11px] leading-relaxed bg-black/30 rounded-lg p-3 overflow-x-auto font-mono max-h-48">
            {JSON.stringify(target.artifact, null, 2)}
          </pre>
          <button onClick={handleCopy} className="btn-secondary text-xs py-1.5">
            <Copy className="w-3.5 h-3.5" /> {copied ? t('agentPublish.copied') : t('agentPublish.copy')}
          </button>
        </>
      )}
    </div>
  )
}

export function AgentPublishCard({
  chain,
  agentId,
}: {
  chain: SubscriptionChainKey | 'central'
  agentId: number | null
}) {
  const { t } = useTranslation()
  const { plan, isLoading, error } = useAgentPublish(chain, agentId)

  const groups = useMemo(() => {
    const targets = plan?.targets ?? []
    return {
      auto: targets.filter((x) => x.mode === 'auto'),
      manual: targets.filter((x) => x.mode === 'manual'),
    }
  }, [plan])

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <PackageOpen className="w-4 h-4 text-accent-purple" />
        <h2 className="text-lg font-semibold">{t('agentPublish.title')}</h2>
      </div>
      <p className="text-xs text-text-muted">{t('agentPublish.subtitle')}</p>

      {isLoading && (
        <div className="py-8 text-center text-text-muted">
          <Loader2 className="w-5 h-5 animate-spin mx-auto" />
        </div>
      )}

      {!isLoading && error && (
        <p className="text-xs text-red-400">
          {t(error === 'AGENT_NOT_FOUND' ? 'agentPublish.notFound' : 'agentPublish.errNetwork')}
        </p>
      )}

      {!isLoading && !error && plan && (
        <>
          {groups.auto.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs uppercase tracking-wide text-text-muted">{t('agentPublish.groupAuto')}</h3>
              {groups.auto.map((target) => (
                <TargetRow key={target.id} target={target} />
              ))}
            </div>
          )}

          {groups.manual.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs uppercase tracking-wide text-text-muted">{t('agentPublish.groupManual')}</h3>
              {groups.manual.map((target) => (
                <TargetRow key={target.id} target={target} />
              ))}
            </div>
          )}

          <p className="text-[11px] text-text-muted">{t('agentPublish.footnote')}</p>
        </>
      )}
    </div>
  )
}
