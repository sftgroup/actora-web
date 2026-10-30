// ---------------------------------------------------------------------------
// Actora — Webhook 订阅卡（074，用于开发者控制台）
// ---------------------------------------------------------------------------
// · 列表只显示 owner 自己的订阅；secret 仅在创建响应里出现一次。
// · 事件默认 receipt.created；端点掉线/恢复需显式勾选。
// ---------------------------------------------------------------------------
'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Copy, Loader2, Plus, Trash2, Webhook } from 'lucide-react'
import { WEBHOOK_EVENT_OPTIONS, useWebhooks, type WebhookEventName } from '@/hooks/useWebhooks'

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentWebhooks.errUnauthorized',
  INVALID_URL: 'agentWebhooks.errInvalidUrl',
  ENDPOINT_EXISTS: 'agentWebhooks.errExists',
  TOO_MANY_ENDPOINTS: 'agentWebhooks.errTooMany',
  INVALID_EVENTS: 'agentWebhooks.errInvalidEvents',
  ENDPOINT_NOT_FOUND: 'agentWebhooks.errNotFound',
  NETWORK: 'agentWebhooks.errNetwork',
}

function eventLabelKey(event: string): string {
  return `agentWebhooks.events.${event.replace(/\./g, '_')}`
}

export function AgentWebhooksCard({
  accessToken,
  chain,
  agentId,
}: {
  accessToken: string | null
  chain: string
  agentId: number | null
}) {
  const { t } = useTranslation()
  const { endpoints, isLoading, isSubmitting, error, newSecret, create, revoke, dismissSecret } =
    useWebhooks(accessToken)

  const [url, setUrl] = useState('')
  const [events, setEvents] = useState<WebhookEventName[]>(['receipt.created'])
  const [scoped, setScoped] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const toggleEvent = (event: WebhookEventName) => {
    setEvents((prev) => (prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]))
  }

  const handleCreate = async () => {
    setNotice(null)
    try {
      await create({
        url,
        events,
        chain: scoped && agentId !== null ? chain : undefined,
        agentId: scoped ? agentId : null,
      })
      setUrl('')
      setNotice(t('agentWebhooks.created'))
    } catch {
      /* 错误码由 hook 写入 error */
    }
  }

  const handleCopy = async () => {
    if (!newSecret) return
    try {
      await navigator.clipboard.writeText(newSecret.secret)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Webhook className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold text-text-primary">{t('agentWebhooks.title')}</h3>
        {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" />}
      </div>
      <p className="text-xs text-text-muted">{t('agentWebhooks.subtitle')}</p>

      {newSecret && (
        <div className="rounded-lg border border-green-400/20 bg-green-400/5 p-3 space-y-2">
          <p className="text-xs text-green-400">{t('agentWebhooks.secretOnce')}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs font-mono break-all text-text-primary">{newSecret.secret}</code>
            <button onClick={handleCopy} className="btn-secondary p-2" title={t('agentWebhooks.copy')}>
              {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button onClick={dismissSecret} className="text-xs text-text-muted hover:text-text-primary">
              {t('agentWebhooks.dismiss')}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {endpoints.length === 0 && !isLoading && (
          <p className="text-xs text-text-muted">{t('agentWebhooks.empty')}</p>
        )}
        {endpoints.map((ep) => (
          <div
            key={ep.id}
            className="flex items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] p-3"
          >
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-xs font-mono break-all text-text-primary">{ep.url}</p>
              <p className="text-[11px] text-text-muted">
                {ep.chain === '*' ? t('agentWebhooks.scopeAll') : `${ep.chain}${ep.agentId !== null ? ` #${ep.agentId}` : ''}`}
                {' · '}
                {ep.events.join(', ')}
              </p>
              {ep.failureCount > 0 && (
                <p className="text-[11px] text-red-400">
                  {t('agentWebhooks.failures', { count: ep.failureCount })}
                  {ep.lastError ? ` — ${ep.lastError}` : ''}
                </p>
              )}
            </div>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] ${
                ep.active ? 'bg-green-400/10 text-green-400' : 'bg-white/5 text-text-muted'
              }`}
            >
              {ep.active ? t('agentWebhooks.active') : t('agentWebhooks.inactive')}
            </span>
            {ep.active && (
              <button
                onClick={() => void revoke(ep.id).catch(() => {})}
                disabled={isSubmitting}
                className="shrink-0 p-1 text-text-muted hover:text-red-400"
                title={t('agentWebhooks.revoke')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2 pt-3 border-t border-white/5">
        <label className="text-xs text-text-muted">{t('agentWebhooks.urlLabel')}</label>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/actora/webhook"
          className="input w-full font-mono text-xs"
        />
        <div className="flex flex-wrap gap-3">
          {WEBHOOK_EVENT_OPTIONS.map((event) => (
            <label key={event} className="flex items-center gap-1.5 text-xs text-text-muted">
              <input
                type="checkbox"
                checked={events.includes(event)}
                onChange={() => toggleEvent(event)}
                className="accent-primary"
              />
              {t(eventLabelKey(event))}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-text-muted">
          <input
            type="checkbox"
            checked={scoped}
            onChange={(e) => setScoped(e.target.checked)}
            className="accent-primary"
          />
          {t('agentWebhooks.scopeCurrent')}
        </label>
        <button
          onClick={() => void handleCreate()}
          disabled={isSubmitting || !url.trim() || events.length === 0}
          className="btn-primary text-sm py-2"
        >
          {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {t('agentWebhooks.add')}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-400 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5" />
          {t(ERROR_KEYS[error] ?? 'agentWebhooks.errGeneric', { error })}
        </p>
      )}
      {notice && (
        <p className="text-xs text-green-400 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" /> {notice}
        </p>
      )}
    </div>
  )
}
