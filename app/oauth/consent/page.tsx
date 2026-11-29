// ---------------------------------------------------------------------------
// app/oauth/consent/page.tsx — OAuth 2.0 授权同意页
// ---------------------------------------------------------------------------
// 网关 GET /oauth/authorize 校验通过后 302 到这里，query 带 request_id /
// client_name / scope。用户登录（EIP-191 钱包签名）后调用
// POST /oauth/authorize/approve，拿到 redirect_url 并跳回 MCP 客户端。
// 页面本身不解析授权请求内容，一切信任判断都在网关侧完成。
// ---------------------------------------------------------------------------

'use client'

import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'

interface ConsentRequest {
  requestId: string
  clientName: string
  scopes: string[]
}

export default function OAuthConsentPage() {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const { accessToken, isLoading, authenticate } = useGatewayAuth(GATEWAY_URL)

  const [request, setRequest] = useState<ConsentRequest | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 用 window.location 读取 query：避免 useSearchParams 的 Suspense 静态化约束。
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const requestId = q.get('request_id') ?? ''
    if (!requestId) {
      setInvalid(true)
      return
    }
    setRequest({
      requestId,
      clientName: q.get('client_name') || 'Unknown client',
      scopes: (q.get('scope') || '').split(/\s+/).filter(Boolean),
    })
  }, [])

  const decide = async (decision: 'allow' | 'deny') => {
    if (!request || busy) return
    setBusy(true)
    setError(null)
    try {
      const token = accessToken ?? (await authenticate())
      if (!token) throw new Error(t('oauthConsent.signInRequired'))
      const res = await gatewayFetchAuthed('/oauth/authorize/approve', {
        method: 'POST',
        token,
        body: { request_id: request.requestId, decision },
      })
      const data = await res.json() as { redirect_url?: string; error?: string; error_description?: string }
      if (!res.ok || !data.redirect_url) {
        throw new Error(data.error_description || data.error || t('oauthConsent.failed'))
      }
      window.location.href = data.redirect_url
    } catch (e) {
      setError(e instanceof Error ? e.message : t('oauthConsent.failed'))
      setBusy(false)
    }
  }

  const scopeLabel = (scope: string) => {
    if (scope === 'mcp:read') return t('oauthConsent.scopeRead')
    if (scope === 'mcp:write') return t('oauthConsent.scopeWrite')
    return scope
  }

  if (invalid) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-card max-w-md w-full p-8 text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <p className="text-sm text-text-secondary">{t('oauthConsent.invalidRequest')}</p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="glass-card max-w-md w-full p-8">
        <div className="flex items-center justify-center mb-5">
          <div className="w-12 h-12 rounded-xl bg-accent-purple/15 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-accent-purple" />
          </div>
        </div>

        <h1 className="text-lg font-semibold text-center">
          {t('oauthConsent.title', { client: request?.clientName ?? '…' })}
        </h1>
        <p className="text-sm text-text-secondary text-center mt-2">
          {t('oauthConsent.intro', { client: request?.clientName ?? '…' })}
        </p>

        <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4">
          <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">
            {t('oauthConsent.scopeTitle')}
          </p>
          <ul className="space-y-2">
            {(request?.scopes ?? []).map((scope) => (
              <li key={scope} className="flex items-start gap-2 text-sm text-text-secondary">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-accent-purple flex-shrink-0" />
                <span>{scopeLabel(scope)}</span>
              </li>
            ))}
          </ul>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!isConnected ? (
          <div className="mt-6 flex flex-col items-center gap-3">
            <p className="text-xs text-text-muted">{t('oauthConsent.signInRequired')}</p>
            <WalletConnect />
          </div>
        ) : (
          <div className="mt-6 flex gap-3">
            <button
              onClick={() => decide('deny')}
              disabled={busy || !request}
              className="flex-1 py-2.5 rounded-lg border border-white/10 text-sm text-text-secondary hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              {t('oauthConsent.deny')}
            </button>
            <button
              onClick={() => decide('allow')}
              disabled={busy || !request || isLoading}
              className="flex-1 py-2.5 rounded-lg btn-primary text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('oauthConsent.allow')}
            </button>
          </div>
        )}

        <p className="mt-6 text-[11px] leading-relaxed text-text-muted text-center">
          {t('oauthConsent.footnote')}
        </p>
      </div>
    </main>
  )
}
