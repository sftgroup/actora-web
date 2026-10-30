// ---------------------------------------------------------------------------
// Actora — AgentPassport（071 护照卡）
// ---------------------------------------------------------------------------
// 把 064 / 066 的底座一次性摊开给访问者：
//   ① 身份：chain / agentId / owner / 描述来源（derived 派生 或 declared 开发者声明）
//   ② 可调用端点：kind + url + 探活状态 + 最近探活时间
//   ③ 观测三态：verified / limited / unobserved —— 描述「掌握了多少可信观测」，
//      不是好坏；unobserved 时显示「暂无观测」而不是 0 分。
//   ④ 最近调用回执（065）：回执只证明平台签发过这次调用且字段未被改动。
// ---------------------------------------------------------------------------
'use client'

import { useTranslation } from 'react-i18next'
import { Activity, AlertTriangle, Clock, FileCheck2, Link2, Plug, ShieldCheck, ShieldQuestion } from 'lucide-react'
import { shortAddress } from '@/lib/format'
import { GATEWAY_URL } from '@/lib/gateway'
import { useAgentReceipts } from '@/hooks/useAgentReceipts'
import type {
  AgentEndpointInfo,
  AgentReputationBucket,
  AgentSpecInfo,
} from '@/hooks/aimarket/useAgentRegistry'

const STATE_STYLE: Record<AgentReputationBucket['state'], string> = {
  verified: 'bg-green-400/10 text-green-400',
  limited: 'bg-yellow-400/10 text-yellow-400',
  unobserved: 'bg-white/5 text-text-muted',
}

const ENDPOINT_STYLE: Record<AgentEndpointInfo['status'], string> = {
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

export interface AgentPassportProps {
  chain: string
  agentId: number
  owner?: string
  spec?: AgentSpecInfo | null
  endpoints?: AgentEndpointInfo[]
  reputation?: AgentReputationBucket | null
}

export function AgentPassport({
  chain,
  agentId,
  owner,
  spec,
  endpoints = [],
  reputation,
}: AgentPassportProps) {
  const { t } = useTranslation()

  const state = reputation?.state ?? 'unobserved'
  const successRate =
    reputation?.successRate === null || reputation?.successRate === undefined
      ? null
      : (reputation.successRate * 100).toFixed(1)
  const avgLatency = reputation?.avgLatencyMs ?? null

  return (
    <section className="glass-card p-6 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-accent-cyan" /> {t('passport.title')}
        </h2>
        <span className="text-xs font-mono text-text-muted">
          {chain} · #{agentId}
        </span>
      </header>

      {/* ① 身份 */}
      <div>
        <h3 className="text-sm font-medium text-text-secondary mb-2">{t('passport.identity')}</h3>
        <dl className="grid sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-white/3 border border-white/5 p-3">
            <dt className="text-xs text-text-muted mb-0.5">{t('passport.owner')}</dt>
            <dd className="font-mono text-xs">{owner ? shortAddress(owner) : t('passport.noValue')}</dd>
          </div>
          <div className="rounded-xl bg-white/3 border border-white/5 p-3">
            <dt className="text-xs text-text-muted mb-0.5">{t('passport.origin')}</dt>
            <dd className="text-xs">
              {spec ? t(`passport.origin_${spec.origin}`) : t('passport.notDeclared')}
            </dd>
          </div>
          <div className="rounded-xl bg-white/3 border border-white/5 p-3">
            <dt className="text-xs text-text-muted mb-0.5">{t('passport.specVersion')}</dt>
            <dd className="text-xs">{spec?.specVersion ?? t('passport.noValue')}</dd>
          </div>
          <div className="rounded-xl bg-white/3 border border-white/5 p-3">
            <dt className="text-xs text-text-muted mb-0.5">{t('passport.updatedAt')}</dt>
            <dd className="text-xs">{formatTime(spec?.updatedAt) || t('passport.noValue')}</dd>
          </div>
        </dl>
      </div>

      {/* ② 端点 */}
      <div>
        <h3 className="text-sm font-medium text-text-secondary mb-2 flex items-center gap-2">
          <Plug className="w-4 h-4 text-accent-purple" /> {t('passport.endpoints')}
        </h3>
        {endpoints.length === 0 ? (
          <p className="text-xs text-text-muted">{t('passport.noEndpoints')}</p>
        ) : (
          <ul className="space-y-2">
            {endpoints.map((ep) => (
              <li
                key={`${ep.kind}-${ep.url}`}
                className="rounded-xl bg-white/3 border border-white/5 p-3 flex flex-wrap items-center gap-2"
              >
                <span className="px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan text-xs uppercase">
                  {ep.kind}
                </span>
                {ep.isPrimary && (
                  <span className="px-2 py-0.5 rounded-full bg-accent-purple/10 text-accent-purple text-xs">
                    {t('passport.primary')}
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded-full text-xs ${ENDPOINT_STYLE[ep.status]}`}>
                  {t(`passport.status_${ep.status}`)}
                </span>
                <span className="text-xs font-mono text-text-secondary break-all flex-1 min-w-0">
                  {ep.url}
                </span>
                <span className="text-[11px] text-text-muted flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {ep.probedAt
                    ? t('passport.probedAt', { time: formatTime(ep.probedAt) })
                    : t('passport.neverProbed')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ③ 观测三态 */}
      <div data-testid="passport-reputation">
        <h3 className="text-sm font-medium text-text-secondary mb-2 flex items-center gap-2">
          <Activity className="w-4 h-4 text-green-400" /> {t('passport.reputationTitle')}
        </h3>
        <div className="rounded-xl bg-white/3 border border-white/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`px-2 py-0.5 rounded-full text-xs ${STATE_STYLE[state]}`}>
              {t(`passport.state_${state}`)}
            </span>
            <span className="text-xs text-text-muted">
              {t('passport.observations')}: {reputation?.observationCount ?? 0}
            </span>
          </div>
          <p className="text-xs text-text-muted">{t(`passport.stateDesc_${state}`)}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg bg-white/3 p-2">
              <div className="text-text-muted mb-0.5">{t('passport.receipts')}</div>
              <div className="font-medium">{reputation?.receiptCount ?? 0}</div>
            </div>
            <div className="rounded-lg bg-white/3 p-2">
              <div className="text-text-muted mb-0.5">{t('passport.settlements')}</div>
              <div className="font-medium">{reputation?.settlementCount ?? 0}</div>
            </div>
            <div className="rounded-lg bg-white/3 p-2">
              <div className="text-text-muted mb-0.5">{t('passport.feedback')}</div>
              <div className="font-medium">{reputation?.feedbackCount ?? 0}</div>
            </div>
            <div className="rounded-lg bg-white/3 p-2">
              <div className="text-text-muted mb-0.5">{t('passport.successRate')}</div>
              <div className="font-medium">{successRate === null ? t('passport.noValue') : `${successRate}%`}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-text-muted">
            <span>
              {t('passport.avgLatency')}:{' '}
              <span className="text-text-secondary">
                {avgLatency === null ? t('passport.noValue') : `${avgLatency} ms`}
              </span>
            </span>
            <span>
              {t('passport.lastActivity')}:{' '}
              <span className="text-text-secondary">
                {formatTime(reputation?.lastActivityAt) || t('passport.noValue')}
              </span>
            </span>
          </div>

          {state === 'unobserved' && (
            <p className="text-xs text-text-muted flex items-center gap-1.5">
              <ShieldQuestion className="w-3.5 h-3.5" /> {t('passport.noScoreNote')}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

export interface AgentReceiptsCardProps {
  chain: string
  agentId: number
  limit?: number
}

/** ④ 最近调用回执：公开可回查，签名状态直接展示（未配置私钥时为空签名）。 */
export function AgentReceiptsCard({ chain, agentId, limit = 5 }: AgentReceiptsCardProps) {
  const { t } = useTranslation()
  const { receipts, isLoading, isError } = useAgentReceipts(chain, agentId, limit)

  return (
    <section className="glass-card p-6 space-y-3">
      <h2 className="text-lg font-semibold flex items-center gap-2">
        <FileCheck2 className="w-4 h-4 text-accent-cyan" /> {t('passport.receiptsTitle')}
      </h2>
      <p className="text-xs text-text-muted">{t('passport.receiptsNote')}</p>

      {isLoading && <p className="text-xs text-text-muted">{t('passport.loading')}</p>}
      {isError && (
        <p className="text-xs text-red-400 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5" /> {t('passport.receiptsError')}
        </p>
      )}

      {!isLoading && !isError && receipts.length === 0 && (
        <p className="text-xs text-text-muted">{t('passport.noReceipts')}</p>
      )}

      {receipts.length > 0 && (
        <ul className="divide-y divide-white/5">
          {receipts.map((r) => (
            <li key={r.receiptId} className="py-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`px-2 py-0.5 rounded-full ${
                  r.status === 'ok' ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'
                }`}
              >
                {r.status}
              </span>
              <span className="text-text-secondary">{r.kind}</span>
              <span className="font-mono text-text-muted">{r.receiptId.slice(0, 8)}…</span>
              <span className="text-text-muted">
                {r.latencyMs === null ? t('passport.noValue') : t('passport.latency', { ms: r.latencyMs })}
              </span>
              <span className={r.signature ? 'text-green-400' : 'text-text-muted'}>
                {r.signature ? t('passport.signed') : t('passport.unsigned')}
              </span>
              <span className="text-text-muted ml-auto">{formatTime(r.issuedAt)}</span>
              <a
                href={`${GATEWAY_URL}/api/v1/receipts/${r.receiptId}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent-cyan hover:underline flex items-center gap-1"
              >
                <Link2 className="w-3 h-3" /> {t('passport.viewReceipt')}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
