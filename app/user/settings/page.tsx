// app/user/settings/page.tsx — API Settings (Glassmorphism Dark)
// Own LLM keys are stored encrypted server-side via the Gateway (POST /tenant/keys)
// and used by the SSE chat pipeline (resolved server-side, never exposed to the browser).
'use client'

import { useState, useEffect, useCallback } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Settings, Plus, Trash2, Check, X, Zap, Key, Copy, Eye, EyeOff, Loader2, ShieldCheck, AlertTriangle } from 'lucide-react'
import { useAccount } from 'wagmi'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useTranslation } from 'react-i18next'
import { GATEWAY_URL_OPTIONAL } from '@/lib/gateway'

// Preset OpenAI-compatible providers (endpoint base, no /chat/completions suffix).
// Users may also pick "custom" and enter their own endpoint + model.
interface ProviderPreset {
  id: string
  name: string
  endpoint: string
  models: string[]
}

const PROVIDERS: ProviderPreset[] = [
  { id: 'openai', name: 'OpenAI', endpoint: 'https://api.openai.com/v1', models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'] },
  { id: 'deepseek', name: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'] },
  { id: 'moonshot', name: 'Moonshot (Kimi)', endpoint: 'https://api.moonshot.cn/v1', models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-k2-0905-preview'] },
  { id: 'zhipu', name: 'Zhipu GLM', endpoint: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4-plus', 'glm-4-flash', 'glm-4-air'] },
  { id: 'siliconflow', name: 'SiliconFlow', endpoint: 'https://api.siliconflow.cn/v1', models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'] },
  { id: 'ollama', name: 'Ollama (local)', endpoint: 'http://localhost:11434/v1', models: ['llama3.1'] },
  { id: 'custom', name: 'Custom', endpoint: '', models: [] },
]

const GATEWAY = GATEWAY_URL_OPTIONAL

export default function SettingsPage() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const { accessToken, isAuthenticated, context, refreshContext } = useGatewayAuth(GATEWAY)

  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ── Own key CRUD ────────────────────────────────────────────────────
  const deleteKey = async (id: string) => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(`${GATEWAY}/api/v1/tenant/keys/${id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!r.ok) throw new Error((await r.json()).error || t('userSettings.deleteFailed'))
      await refreshContext()
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const validateKey = async (id: string) => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(`${GATEWAY}/api/v1/tenant/keys/${id}/validate`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}` },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || t('userSettings.validateFailed'))
      await refreshContext()
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const addKey = async (input: { provider: string; endpoint: string; api_key: string; model: string; label?: string }) => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(`${GATEWAY}/api/v1/tenant/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(input),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || t('userSettings.addFailed'))
      await refreshContext()
      return true
    } catch (e: any) {
      setError(e.message)
      return false
    } finally { setBusy(false) }
  }

  const ownKeys = context?.ownKeys || []

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="heading-md flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center">
                <Settings className="w-5 h-5 text-accent-purple" />
              </div>{t('userSettings.title')}
            </h1>
            <p className="body text-text-secondary mt-1">{t('userSettings.subtitle')}</p>
          </div>
          <button
            onClick={() => { setShowForm(v => !v); setError(null) }}
            disabled={!isAuthenticated}
            className="btn-primary text-sm py-2 disabled:opacity-30"
          >
            <Plus className="w-4 h-4" /> {t('userSettings.addKey')}
          </button>
        </div>

        {!isConnected && (
          <div className="glass-card p-6 text-sm text-text-muted flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
            {t('userSettings.connectHint')}
          </div>
        )}

        {error && (
          <div className="glass-card p-4 text-sm text-red-400 flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* ── Platform API Key ─────────────────────────────────────── */}
        <PlatformApiKey accessToken={accessToken} />

        {/* ── Own LLM Keys (server-stored BYOK) ───────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-secondary">
            <ShieldCheck className="w-4 h-4 text-accent-cyan" /> {t('userSettings.ownKeys')}
            <span className="text-xs font-normal text-text-muted">{t('userSettings.ownKeysHint')}</span>
          </div>

          {ownKeys.length === 0 && !showForm ? (
            <div className="glass-card p-8 text-center">
              <Zap className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-30" />
              <p className="text-sm text-text-secondary">{t('userSettings.emptyOwnKeys')}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {ownKeys.map(k => (
                <div key={k.id} className="glass-card glass-card-hover p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4 text-accent-cyan" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm flex items-center gap-2">
                        {k.label || t('userSettings.providerKey', { provider: k.provider })}
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded-full ${k.is_active ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'}`}
                        >
                          {k.is_active ? t('userSettings.active') : t('userSettings.inactive')}
                        </span>
                      </div>
                      <div className="text-xs text-text-muted truncate">{k.provider} · {k.model} · {k.endpoint?.replace(/^https?:\/\//, '')}</div>
                      {k.last_validated && <div className="text-[11px] text-text-muted">{t('userSettings.validated', { date: new Date(k.last_validated).toLocaleString() })}</div>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => validateKey(k.id)} disabled={busy} className="text-xs px-2 py-1 rounded-lg bg-white/5 text-text-muted hover:text-accent-cyan transition-colors disabled:opacity-30">
                      {t('userSettings.validate')}
                    </button>
                    <button onClick={() => deleteKey(k.id)} disabled={busy} className="text-text-muted hover:text-red-400 transition-colors disabled:opacity-30">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showForm && isAuthenticated && (
            <KeyForm
              busy={busy}
              onSubmit={async (input) => {
                const ok = await addKey(input)
                if (ok) setShowForm(false)
              }}
              onCancel={() => setShowForm(false)}
            />
          )}
        </div>
      </div>
    </AppLayout>
  )
}

// ── Add-key form with preset providers ─────────────────────────────────────

function KeyForm({ busy, onSubmit, onCancel }: {
  busy: boolean
  onSubmit: (input: { provider: string; endpoint: string; api_key: string; model: string; label?: string }) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [provider, setProvider] = useState(PROVIDERS[0]!.id)
  const [endpoint, setEndpoint] = useState(PROVIDERS[0]!.endpoint)
  const [model, setModel] = useState(PROVIDERS[0]!.models[0]!)
  const [apiKey, setApiKey] = useState('')
  const [label, setLabel] = useState('')
  const [customModel, setCustomModel] = useState('')

  const preset = PROVIDERS.find(p => p.id === provider)!

  const applyProvider = (id: string) => {
    setProvider(id)
    const p = PROVIDERS.find(x => x.id === id)!
    setEndpoint(p.endpoint)
    setModel(p.models[0] || '')
    setCustomModel('')
  }

  const resolvedModel = provider === 'custom' ? customModel.trim() : model

  const handleSubmit = async () => {
    if (!apiKey.trim() || !endpoint.trim() || !resolvedModel) return
    await onSubmit({
      provider,
      endpoint: endpoint.trim(),
      api_key: apiKey.trim(),
      model: resolvedModel,
      label: label.trim() || undefined,
    })
  }

  return (
    <div className="glass-card p-6 space-y-4">
      <h2 className="text-lg font-semibold">{t('userSettings.addOwnKey')}</h2>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="text-sm text-text-secondary mb-1.5 block">{t('userSettings.providerLabel')}</label>
          <select
            value={provider}
            onChange={e => applyProvider(e.target.value)}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors"
          >
            {PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm text-text-secondary mb-1.5 block">{t('userSettings.labelOptional')}</label>
          <input
            value={label}
            onChange={e => setLabel(e.target.value)}
            placeholder={t('userSettings.labelPlaceholder')}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-sm text-text-secondary mb-1.5 block">{t('userSettings.endpointLabel')}</label>
          <input
            value={endpoint}
            onChange={e => setEndpoint(e.target.value)}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors font-mono"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="text-sm text-text-secondary mb-1.5 block">{t('userSettings.modelLabel')}</label>
          {provider === 'custom' ? (
            <input
              value={customModel}
              onChange={e => setCustomModel(e.target.value)}
              placeholder={t('userSettings.modelPlaceholder')}
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors font-mono"
            />
          ) : (
            <select
              value={model}
              onChange={e => setModel(e.target.value)}
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors"
            >
              {preset.models.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="text-sm text-text-secondary mb-1.5 block">{t('userSettings.apiKeyLabel')}</label>
          <input
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            type="password"
            placeholder={t('userSettings.apiKeyPlaceholder')}
            className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-purple/40 transition-colors font-mono"
          />
        </div>
      </div>
      <div className="flex gap-3 pt-2">
        <button onClick={handleSubmit} disabled={busy || !apiKey.trim() || !resolvedModel} className="btn-primary text-sm px-6 py-2 disabled:opacity-30">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {t('userSettings.save')}
        </button>
        <button onClick={onCancel} className="btn-secondary text-sm px-6 py-2"><X className="w-4 h-4" /> {t('userSettings.cancel')}</button>
      </div>
    </div>
  )
}

// ── Platform API Key (existing) ────────────────────────────────────────────

function PlatformApiKey({ accessToken }: { accessToken: string | null }) {
  const { t } = useTranslation()
  const [apiKey, setApiKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [copied, setCopied] = useState(false)

  const gatewayUrl = GATEWAY_URL_OPTIONAL

  const fetchApiKey = useCallback(async () => {
    if (!gatewayUrl || !accessToken) return
    setLoading(true)
    setError(null)
    try {
      // Reuse the parent's gateway JWT (useGatewayAuth) — no second
      // challenge/sign/verify. An independent challenge would overwrite the
      // first hook's pending nonce (one pending challenge per wallet), making
      // one of the two verifies 401 "Challenge expired or not found".
      const keyRes = await fetch(`${gatewayUrl}/api/v1/auth/api-key`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const keyData = await keyRes.json()
      if (!keyRes.ok) throw new Error(keyData.error || t('userSettings.fetchKeyFailed'))

      setApiKey(keyData.api_key)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('userSettings.loadKeyFailed'))
    } finally {
      setLoading(false)
    }
  }, [gatewayUrl, accessToken, t])

  useEffect(() => {
    if (accessToken && !apiKey) fetchApiKey()
  }, [accessToken, fetchApiKey, apiKey])

  const copyToClipboard = async () => {
    if (!apiKey) return
    await navigator.clipboard.writeText(apiKey)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!accessToken) {
    return (
      <div className="glass-card p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center"><Key className="w-5 h-5 text-accent-cyan" /></div>
          <div>
            <h2 className="font-semibold">{t('userSettings.platformApiKey')}</h2>
            <p className="text-xs text-text-muted">{t('userSettings.platformKeyConnectHint')}</p>
          </div>
        </div>
        <p className="text-sm text-text-muted">{t('userSettings.platformKeySignIn')}</p>
      </div>
    )
  }

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center"><Key className="w-5 h-5 text-accent-cyan" /></div>
        <div>
          <h2 className="font-semibold">{t('userSettings.platformApiKey')}</h2>
          <p className="text-xs text-text-muted">{t('userSettings.platformKeyUsage')}</p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-text-muted py-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('userSettings.loadingKey')}
        </div>
      ) : error ? (
        <div className="space-y-3">
          <p className="text-sm text-red-400">{error}</p>
          <button onClick={fetchApiKey} className="btn-secondary text-sm py-1.5">{t('userSettings.retry')}</button>
        </div>
      ) : apiKey ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2.5 bg-white/5 border border-white/5 rounded-lg text-sm font-mono select-all break-all">
              {showKey ? apiKey : apiKey.slice(0, 12) + '•'.repeat(28)}
            </code>
            <button
              onClick={() => setShowKey(!showKey)}
              className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-muted"
              title={showKey ? t('userSettings.hide') : t('userSettings.show')}
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              onClick={copyToClipboard}
              className="p-2 rounded-lg hover:bg-white/5 transition-colors text-text-muted"
              title={t('userSettings.copy')}
            >
              {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
          <div className="text-xs text-text-muted bg-white/3 rounded-lg p-3 space-y-1">
            <p className="font-medium text-text-secondary mb-1">{t('userSettings.usage')}</p>
            <code className="block">curl -H &quot;X-Api-Key: {apiKey.slice(0, 12)}...&quot; {gatewayUrl}/api/v1/agent/runs</code>
          </div>
        </div>
      ) : (
        <button onClick={fetchApiKey} className="btn-primary text-sm py-2"><Key className="w-4 h-4" /> {t('userSettings.generateKey')}</button>
      )}
    </div>
  )
}
