// app/studio/encrypt/page.tsx — Step 3: Encrypt & Configure
'use client'

import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Shield, Key, Download, RefreshCw, Globe } from 'lucide-react'
import { useStudio } from '@/components/studio/StudioContext'
import { StepNav } from '@/components/studio/StepNav'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'

/** 网关托管的 payload 密钥（每个 Agent 一把）。私钥绝不出现在列表响应里。 */
interface HostedPayloadKey {
  keyId: string
  publicKey: string
  payloadKeyMode: string
  chain: string | null
  agentId: number | null
  exportCount: number
  lastExportedAt: string | null
  createdAt: string
}

type ExportedPayloadKey = HostedPayloadKey & { privateKey: string }

export default function EncryptPage() {
  const { t } = useTranslation()
  const { form, setForm, fieldErrors, clearFieldError, publishCurrency, publishChain } = useStudio()
  // 导出需要网关身份（密钥归属登录钱包）；lazy 触发，避免进页面就弹签名。
  const { accessToken, isLoading: authLoading, isAuthenticated, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [keys, setKeys] = useState<HostedPayloadKey[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [keyError, setKeyError] = useState<string | null>(null)

  /** 取当前可用 token；未登录时触发一次签名并提示用户重试。 */
  const ensureToken = useCallback(async (): Promise<string | null> => {
    if (isAuthenticated && accessToken) return accessToken
    if (!authLoading) {
      await authenticate()
      setHint(t('studio.hostedKeySignThenRetry'))
    }
    return null
  }, [isAuthenticated, accessToken, authLoading, authenticate, t])

  const loadKeys = useCallback(async () => {
    setBusy(true); setKeyError(null); setHint(null)
    try {
      const token = await ensureToken()
      if (!token) return
      const res = await gatewayFetchAuthed('/api/v1/agents/payload-keys', { token })
      const data = (await res.json().catch(() => null)) as { keys?: HostedPayloadKey[]; error?: string } | null
      if (!res.ok) throw new Error(data?.error || t('studio.hostedKeyLoadFailed', { status: res.status }))
      setKeys(data?.keys ?? [])
    } catch (e: any) {
      setKeyError(e?.message || t('studio.hostedKeyLoadFailed', { status: '?' }))
    } finally { setBusy(false) }
  }, [ensureToken, t])

  const exportKey = useCallback(async (keyId: string) => {
    setBusy(true); setKeyError(null); setHint(null)
    try {
      const token = await ensureToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/agents/payload-keys/${keyId}/export`, { method: 'POST', token })
      const data = (await res.json().catch(() => null)) as { key?: ExportedPayloadKey; error?: string } | null
      if (!res.ok || !data?.key?.privateKey) {
        throw new Error(data?.error || t('studio.hostedKeyExportFailed', { status: res.status }))
      }
      const k = data.key
      // 私钥只经浏览器内存流转：直接落成本地 JSON 文件，不经任何第三方。
      const blob = new Blob([
        JSON.stringify({
          keyId: k.keyId,
          agentId: k.agentId,
          chain: k.chain,
          payloadKeyMode: k.payloadKeyMode,
          publicKey: k.publicKey,
          privateKey: k.privateKey,
          exportedAt: new Date().toISOString(),
        }, null, 2),
      ], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `actora-payload-key-${k.agentId ?? k.keyId}.json`
      a.click()
      URL.revokeObjectURL(url)
      await loadKeys()
    } catch (e: any) {
      setKeyError(e?.message || t('studio.hostedKeyExportFailed', { status: '?' }))
    } finally { setBusy(false) }
  }, [ensureToken, loadKeys, t])

  return (
    <>
      <div className="glass-card p-6 space-y-5">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Shield className="w-5 h-5 text-accent-purple" /> {t('studio.encryptTitle')}
        </h2>
        <p className="text-sm text-text-muted">
          {t('studio.encryptDesc')}
        </p>
        <div className="space-y-4">
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">{t('studio.pricingModel')}</label>
            <div className="flex gap-3">
              {[{ value: 'subscription', label: t('studio.subscriptionOpt') }, { value: 'per-use', label: t('studio.perUseOpt') }].map(opt => (
                <button key={opt.value}
                  onClick={() => setForm({...form, pricingType: opt.value as 'subscription' | 'per-use'})}
                  className={`px-4 py-2 rounded-lg text-sm border transition-colors ${
                    form.pricingType === opt.value
                      ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/20'
                      : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary'
                  }`}>{opt.label}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-sm text-text-secondary mb-1.5 block">
              {form.pricingType === 'subscription'
                ? t('studio.monthlyPrice', { symbol: publishCurrency })
                : t('studio.pricePerUseUsd')}
            </label>
            <input value={form.price} onChange={e => { setForm({...form, price: e.target.value}); clearFieldError('price') }} placeholder={t('studio.pricePlaceholder')}
              className={`w-full px-4 py-2.5 bg-white/5 border rounded-xl text-sm focus:outline-none transition-colors ${fieldErrors.price ? 'border-red-400/40' : 'border-white/5 focus:border-accent-purple/40'}`} />
            {fieldErrors.price && <p className="text-xs text-red-400 mt-1">{fieldErrors.price}</p>}
            {/* 按次调用以 USDC 结算，单位是美元；`priceUsdCents` 直接取这里 ×100。
                但 x402 仅在 Base 提供，其它链的按次价不会产生 402 收款。 */}
            {form.pricingType === 'per-use' && (
              <p className="text-xs text-text-muted mt-1">
                {t(publishChain === 'base' ? 'studio.pricePerUseUsdHint' : 'studio.pricePerUseUsdHintNonBase')}
              </p>
            )}
          </div>
          {/* 市场分发配置：只决定「上架」时市场如何调用与展示；发布本身不会上架。 */}
          <div className="p-4 rounded-xl bg-white/3 border border-white/5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-text-secondary">
              <Globe className="w-4 h-4" /> {t('studio.marketTitle')}
            </div>
            <p className="text-xs text-text-muted">{t('studio.marketDesc')}</p>

            {form.publishMethod === 'central' && (
              <p className="text-xs text-yellow-400/80">{t('studio.marketCentralNote')}</p>
            )}
            <>
                <div>
                  <label className="text-xs text-text-muted mb-1 block">{t('studio.marketEndpoint')}</label>
                  <input
                    value={form.listing.endpoint}
                    onChange={e => setForm({ ...form, listing: { ...form.listing, endpoint: e.target.value } })}
                    placeholder="https://your-agent.example.com/a2a"
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-purple/40"
                  />
                  <p className="text-[11px] text-text-muted mt-1">{t('studio.marketEndpointHint')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-text-muted mb-1 block">{t('studio.marketProtocol')}</label>
                    <div className="flex gap-2">
                      {(['a2a', 'mcp'] as const).map(p => (
                        <button key={p}
                          onClick={() => setForm({ ...form, listing: { ...form.listing, protocol: p } })}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                            form.listing.protocol === p
                              ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/20'
                              : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary'
                          }`}>{p.toUpperCase()}</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-text-muted mb-1 block">{t('studio.marketVisibility')}</label>
                    <div className="flex gap-2">
                      {(['public', 'unlisted'] as const).map(v => (
                        <button key={v}
                          onClick={() => setForm({ ...form, listing: { ...form.listing, visibility: v } })}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                            form.listing.visibility === v
                              ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/20'
                              : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary'
                          }`}>{t(`studio.visibility_${v}`)}</button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-text-muted mb-1 block">{t('agentListing.paymentLink')}</label>
                  <input
                    value={form.listing.paymentLinkUrl}
                    onChange={e => setForm({ ...form, listing: { ...form.listing, paymentLinkUrl: e.target.value } })}
                    placeholder={t('agentListing.paymentLinkPlaceholder')}
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-purple/40"
                  />
                </div>

                <div>
                  <label className="text-xs text-text-muted mb-1 block">{t('agentListing.paymentWebhook')}</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.listing.paymentWebhookSecret}
                    onChange={e => setForm({ ...form, listing: { ...form.listing, paymentWebhookSecret: e.target.value } })}
                    placeholder={t('agentListing.paymentWebhookPlaceholder')}
                    className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-purple/40"
                  />
                  <p className="text-xs text-text-muted mt-1">{t('agentListing.paymentWebhookHint')}</p>
                </div>
              </>
          </div>

          <div className="p-4 rounded-xl bg-accent-purple/5 border border-accent-purple/10">
            <div className="flex items-center gap-2 text-sm font-medium text-accent-purple mb-2">
              <Key className="w-4 h-4" /> {t('studio.sdkPipeline')}
            </div>
            <div className="text-xs text-text-muted space-y-1">
              <p>{t('studio.sdkStep1')}</p>
              <p>{t('studio.sdkStep2')}</p>
              <p>{t('studio.sdkStep3')}</p>
              <p>{t('studio.sdkStep4')}</p>
              <p>{t('studio.sdkStep5')}</p>
            </div>
          </div>

          {/* 平台托管私钥：每个 Agent 一把，私钥由平台加密保管，作者可随时导出 */}
          <div className="p-4 rounded-xl bg-white/3 border border-white/5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <Download className="w-4 h-4" /> {t('studio.hostedKeyTitle')}
              </div>
              <button onClick={() => void loadKeys()} disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-white/5 border border-white/5 text-text-muted hover:text-text-secondary transition-colors disabled:opacity-50">
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                {keys === null ? t('studio.hostedKeyLoad') : t('studio.hostedKeyRefresh')}
              </button>
            </div>
            <p className="text-xs text-text-muted">{t('studio.hostedKeyDesc')}</p>

            {hint && <p className="text-xs text-accent-purple">{hint}</p>}
            {keyError && <p className="text-xs text-red-400">{keyError}</p>}

            {keys !== null && keys.length === 0 && (
              <p className="text-xs text-text-muted">{t('studio.hostedKeyEmpty')}</p>
            )}

            {keys !== null && keys.length > 0 && (
              <div className="space-y-2">
                {keys.map(k => (
                  <div key={k.keyId} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white/3 border border-white/5">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs text-text-secondary truncate">
                        {k.agentId != null
                          ? t('studio.hostedKeyAgent', { id: k.agentId })
                          : t('studio.hostedKeyUnbound')}
                      </div>
                      <div className="text-[11px] text-text-muted font-mono truncate">{k.keyId}</div>
                      <div className="text-[11px] text-text-muted">
                        {t('studio.hostedKeyExportCount', { count: k.exportCount })}
                        {' · '}
                        {new Date(k.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button onClick={() => void exportKey(k.keyId)} disabled={busy}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-accent-purple/15 text-accent-purple border border-accent-purple/20 hover:bg-accent-purple/20 transition-colors disabled:opacity-50">
                      <Download className="w-3.5 h-3.5" /> {t('studio.hostedKeyExport')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <StepNav step={3} />
    </>
  )
}
