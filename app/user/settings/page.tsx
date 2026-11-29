// app/user/settings/page.tsx — API Settings (Glassmorphism Dark)
// Own LLM keys are stored encrypted server-side via the Gateway (POST /tenant/keys)
// and used by the SSE chat pipeline (resolved server-side, never exposed to the browser).
'use client'

import { useState, useEffect, useCallback } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { Settings, Plus, Trash2, Check, X, Zap, Key, Copy, Eye, EyeOff, Loader2, ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react'
import { useAccount } from 'wagmi'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useAuth } from '@/hooks/useAuth'
import { useTranslation } from 'react-i18next'
import { GATEWAY_URL_OPTIONAL, gatewayFetchAuthed } from '@/lib/gateway'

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
  const { accessToken, isAuthenticated, context, refreshContext, error: authError, isLoading: authLoading } = useGatewayAuth(GATEWAY)
  const { apiKey: liveApiKey } = useAuth()

  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ── Own key CRUD ────────────────────────────────────────────────────
  const deleteKey = async (id: string) => {
    setBusy(true); setError(null)
    try {
      const r = await gatewayFetchAuthed(`/api/v1/tenant/keys/${id}`, {
        method: 'DELETE', token: accessToken,
      })
      if (!r.ok) throw new Error((await r.json()).error || t('userSettings.deleteFailed'))
      await refreshContext()
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const validateKey = async (id: string) => {
    setBusy(true); setError(null)
    try {
      const r = await gatewayFetchAuthed(`/api/v1/tenant/keys/${id}/validate`, {
        method: 'POST', token: accessToken,
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || t('userSettings.validateFailed'))
      await refreshContext()
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const setDefaultKey = async (id: string) => {
    setBusy(true); setError(null)
    try {
      const r = await gatewayFetchAuthed(`/api/v1/tenant/keys/${id}/default`, {
        method: 'POST', token: accessToken,
      })
      if (!r.ok) throw new Error((await r.json()).error || t('userSettings.setDefaultFailed'))
      await refreshContext()
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const addKey = async (input: { provider: string; endpoint: string; api_key: string; model: string; label?: string }) => {
    setBusy(true); setError(null)
    try {
      const r = await gatewayFetchAuthed('/api/v1/tenant/keys', {
        method: 'POST',
        token: accessToken,
        body: input,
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
  // 游客 / x402 调用只使用开发者显式设为默认的 Key。
  const guestCallKeyId = ownKeys.find(k => k.is_default)?.id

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

        {isConnected && !isAuthenticated && authLoading && (
          <div className="glass-card p-4 text-sm text-text-muted flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> {t('userSettings.signingIn')}
          </div>
        )}

        {isConnected && !isAuthenticated && !authLoading && authError && (
          <div className="glass-card p-4 text-sm text-red-400 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{t('userSettings.signInFailed')}: {authError}</span>
          </div>
        )}

        {error && (
          <div className="glass-card p-4 text-sm text-red-400 flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* ── Platform API Key ─────────────────────────────────────── */}
        <PlatformApiKey accessToken={accessToken} liveApiKey={liveApiKey} />

        {/* ── Own LLM Keys (server-stored BYOK) ───────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-secondary">
            <ShieldCheck className="w-4 h-4 text-accent-cyan" /> {t('userSettings.ownKeys')}
            <span className="text-xs font-normal text-text-muted">{t('userSettings.ownKeysHint')}</span>
          </div>
          <p className="text-xs text-text-muted">{t('userSettings.guestCallHint')}</p>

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
                        {k.is_default && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-accent-purple/10 text-accent-purple">
                            {t('userSettings.defaultKey')}
                          </span>
                        )}
                        {k.id === guestCallKeyId && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">
                            {t('userSettings.guestCallActive')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-text-muted truncate">{k.provider} · {k.model} · {k.endpoint?.replace(/^https?:\/\//, '')}</div>
                      {k.last_validated && <div className="text-[11px] text-text-muted">{t('userSettings.validated', { date: new Date(k.last_validated).toLocaleString() })}</div>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!k.is_default && (
                      <button onClick={() => setDefaultKey(k.id)} disabled={busy || !k.is_active} className="text-xs px-2 py-1 rounded-lg bg-white/5 text-text-muted hover:text-accent-purple transition-colors disabled:opacity-30">
                        {t('userSettings.setDefault')}
                      </button>
                    )}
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

// ── Platform API Key ───────────────────────────────────────────────────────
// 展示优先级：本次会话新签发（含首次登录 / 轮换）> 旧租户的明文 Key。
// 哈希存储的 Key 无法再次读取，因此提供「重新生成」（POST /tenant/rotate-key）。

function PlatformApiKey({ accessToken, liveApiKey }: { accessToken: string | null; liveApiKey: string | null }) {
  const { t } = useTranslation()
  const [legacyKey, setLegacyKey] = useState<string | null>(null)
  const [rotatedKey, setRotatedKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 已哈希存储 / 从未签发：没有可展示的明文 Key。 */
  const [missing, setMissing] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [copied, setCopied] = useState(false)

  const gatewayUrl = GATEWAY_URL_OPTIONAL
  const oneTimeKey = liveApiKey ?? rotatedKey
  const apiKey = oneTimeKey ?? legacyKey

  const fetchLegacyKey = useCallback(async () => {
    if (!gatewayUrl) { setMissing(true); return }
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      // Reuse the parent's gateway JWT (useGatewayAuth) — no second
      // challenge/sign/verify. An independent challenge would overwrite the
      // first hook's pending nonce (one pending challenge per wallet), making
      // one of the two verifies 401 "Challenge expired or not found".
      const keyRes = await gatewayFetchAuthed('/api/v1/auth/api-key', {
        token: accessToken,
      })
      if (keyRes.status === 404) {
        // R19.1：新租户只存哈希，明文仅在签发时返回过一次。
        setMissing(true)
        return
      }
      const keyData = await keyRes.json()
      if (!keyRes.ok) throw new Error(keyData.error || t('userSettings.fetchKeyFailed'))

      setLegacyKey(keyData.api_key)
      setMissing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('userSettings.loadKeyFailed'))
    } finally {
      setLoading(false)
    }
  }, [gatewayUrl, accessToken, t])

  useEffect(() => {
    if (!accessToken || liveApiKey || rotatedKey || legacyKey || missing || error) return
    void fetchLegacyKey()
  }, [accessToken, liveApiKey, rotatedKey, legacyKey, missing, error, fetchLegacyKey])

  // 新签发 / 轮换的 Key 默认明文展示（本就只有这一次）。
  useEffect(() => {
    if (oneTimeKey) setShowKey(true)
  }, [oneTimeKey])

  const rotateKey = async () => {
    if (!gatewayUrl || !accessToken) return
    setRotating(true)
    setError(null)
    try {
      const res = await gatewayFetchAuthed('/api/v1/tenant/rotate-key', {
        method: 'POST',
        token: accessToken,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('userSettings.rotateKeyFailed'))
      setRotatedKey(data.api_key)
      setLegacyKey(null)
      setMissing(false)
      setConfirming(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('userSettings.rotateKeyFailed'))
      setConfirming(false)
    } finally {
      setRotating(false)
    }
  }

  const copyToClipboard = async () => {
    if (!apiKey) return
    try {
      await navigator.clipboard.writeText(apiKey)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* 剪贴板不可用时保持静默，用户仍可手动选中复制 */
    }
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

  const confirmBlock = (
    <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 space-y-2">
      <p className="text-xs text-amber-400">{t('userSettings.rotateWarning')}</p>
      <div className="flex items-center gap-2">
        <button onClick={rotateKey} disabled={rotating} className="btn-primary text-xs py-1.5 px-3">
          {rotating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {t('userSettings.rotateConfirm')}
        </button>
        <button onClick={() => setConfirming(false)} disabled={rotating} className="btn-secondary text-xs py-1.5 px-3">
          {t('userSettings.cancel')}
        </button>
      </div>
    </div>
  )

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center"><Key className="w-5 h-5 text-accent-cyan" /></div>
        <div>
          <h2 className="font-semibold">{t('userSettings.platformApiKey')}</h2>
          <p className="text-xs text-text-muted">{t('userSettings.platformKeyUsage')}</p>
        </div>
      </div>

      {loading && !apiKey ? (
        <div className="flex items-center gap-2 text-sm text-text-muted py-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('userSettings.loadingKey')}
        </div>
      ) : apiKey ? (
        <div className="space-y-3">
          {error && <p className="text-sm text-red-400">{error}</p>}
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
          {oneTimeKey && (
            <p className="text-[11px] text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> {t('userSettings.keyOnceWarning')}
            </p>
          )}
          <div className="text-xs text-text-muted bg-white/3 rounded-lg p-3 space-y-1">
            <p className="font-medium text-text-secondary mb-1">{t('userSettings.usage')}</p>
            <code className="block">curl -H &quot;X-Api-Key: {apiKey.slice(0, 12)}...&quot; {gatewayUrl}/api/v1/agent/runs</code>
          </div>
          {confirming ? confirmBlock : (
            <button
              onClick={() => setConfirming(true)}
              className="text-xs text-text-muted hover:text-text-secondary inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> {t('userSettings.rotateKey')}
            </button>
          )}
        </div>
      ) : error ? (
        <div className="space-y-3">
          <p className="text-sm text-red-400">{error}</p>
          <button onClick={fetchLegacyKey} className="btn-secondary text-sm py-1.5">{t('userSettings.retry')}</button>
        </div>
      ) : missing ? (
        <div className="space-y-3">
          <p className="text-sm text-text-muted">{t('userSettings.keyHashedHint')}</p>
          {confirming ? confirmBlock : (
            <button onClick={() => setConfirming(true)} className="btn-primary text-sm py-2">
              <Key className="w-4 h-4" /> {t('userSettings.generateKey')}
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-text-muted py-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('userSettings.loadingKey')}
        </div>
      )}
    </div>
  )
}
