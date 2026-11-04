// ---------------------------------------------------------------------------
// Actora — 端点健康度聚合卡（T7）
// ---------------------------------------------------------------------------
// 开发者控制台首屏：一次看清「我名下所有 Agent 的端点现在是否在线」。
// 单 agent 的明细仍在 AgentPassport 里；这里只做 owner 维度汇总 + 掉线引导。
// ---------------------------------------------------------------------------
'use client'

import { useTranslation } from 'react-i18next'
import { Activity, AlertCircle, Clock, Loader2, RefreshCw } from 'lucide-react'
import { useTenantEndpoints, type TenantEndpointStatus } from '@/hooks/useTenantEndpoints'

const STATUS_STYLE: Record<TenantEndpointStatus, string> = {
  live: 'bg-green-400/10 text-green-400',
  failed: 'bg-red-400/10 text-red-400',
  pending: 'bg-white/5 text-text-muted',
  delisted: 'bg-white/5 text-text-muted',
}

function formatTime(value: string | null | undefined): string {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
}

export function AgentEndpointHealthCard({ accessToken }: { accessToken: string | null }) {
  const { t } = useTranslation()
  const { summary, endpoints, isLoading, error, refetch } = useTenantEndpoints(accessToken)

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-accent-cyan" />
          <h3 className="text-sm font-semibold text-text-primary">{t('agentEndpoints.title')}</h3>
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" />}
        </div>
        <button
          onClick={() => void refetch()}
          disabled={isLoading || !accessToken}
          className="btn-secondary p-2"
          title={t('agentEndpoints.refresh')}
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-xs text-text-muted">{t('agentEndpoints.subtitle')}</p>

      {!accessToken ? (
        <p className="text-xs text-text-muted">{t('agentEndpoints.loginHint')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">
              {t('agentEndpoints.counts', { total: summary.total })}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-green-400/10 text-green-400">
              {t('agentEndpoints.live')}: {summary.live}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-red-400/10 text-red-400">
              {t('agentEndpoints.failed')}: {summary.failed}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">
              {t('agentEndpoints.pending')}: {summary.pending}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/5 text-text-muted">
              {t('agentEndpoints.delisted')}: {summary.delisted}
            </span>
            <span className="text-text-muted flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {summary.lastProbeAt
                ? t('agentEndpoints.lastProbe', { time: formatTime(summary.lastProbeAt) })
                : t('agentEndpoints.neverProbed')}
            </span>
          </div>

          {endpoints.length === 0 ? (
            <p className="text-xs text-text-muted">{t('agentEndpoints.empty')}</p>
          ) : (
            <ul className="space-y-2">
              {endpoints.map((ep) => (
                <li
                  key={`${ep.chain}-${ep.agentId}-${ep.kind}-${ep.url}`}
                  className="rounded-xl bg-white/3 border border-white/5 p-3 space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${STATUS_STYLE[ep.status]}`}>
                      {t(`agentEndpoints.status.${ep.status}`)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-accent-purple/10 text-accent-purple text-[11px] uppercase">
                      {ep.kind}
                    </span>
                    <span className="text-xs text-text-secondary">
                      {ep.agentName || t('agentEndpoints.agent', { chain: ep.chain, id: ep.agentId })}
                    </span>
                    <span className="text-[11px] text-text-muted ml-auto flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {ep.probedAt
                        ? t('agentEndpoints.probedAt', { time: formatTime(ep.probedAt) })
                        : t('agentEndpoints.neverProbed')}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-text-secondary break-all">{ep.url}</p>
                  {ep.status === 'failed' && ep.retryAfter && (
                    <p className="text-[11px] text-yellow-400">
                      {t('agentEndpoints.retryAfter', { time: formatTime(ep.retryAfter) })}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {summary.failed > 0 && (
            <p className="text-xs text-yellow-400 flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {t('agentEndpoints.webhookHint', { count: summary.failed })}
            </p>
          )}
        </>
      )}

      {error && (
        <p className="text-xs text-red-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5" />
          {t('agentEndpoints.errLoad')}
        </p>
      )}
    </div>
  )
}
