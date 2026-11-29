// app/claim/page.tsx — 支付成功页：一次性展示 MCP API Key
// ---------------------------------------------------------------------------
// 无钱包用户（邮箱 + Stripe）支付成功后回到这里换取 API Key。
// 支持两种凭证：
//   - session_id：平台套餐（Stripe Checkout 成功页自带）
//   - code：发布者 BYO Stripe（publisher-webhook 返回的一次性领取码）
// Key 只在本页显示一次，服务端只存 hash，不提供二次查看。
// ---------------------------------------------------------------------------
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Copy, KeyRound, Loader2 } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { GATEWAY_URL } from '@/lib/gateway'

interface ClaimResult {
  apiKey: string
  email: string
  purpose: 'tenant-plan' | 'agent-subscription'
  agentId: number | null
  chain: string | null
}

interface ClaimOutcome {
  ok: boolean
  status: number
  data: Partial<ClaimResult> & { error?: string }
}

// 一次性领取：同一凭证在页面生命周期内只发一次请求。
// React StrictMode 会重复执行 effect，若不去重，第二次请求会因「已领取」而 404。
const claimRequests = new Map<string, Promise<ClaimOutcome>>()

function requestClaim(key: string, path: string, body: Record<string, unknown>): Promise<ClaimOutcome> {
  const cached = claimRequests.get(key)
  if (cached) return cached
  const request = fetch(`${GATEWAY_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
    .then(async (res) => {
      const data = await res.json().catch(() => ({}))
      return { ok: res.ok, status: res.status, data }
    })
    .catch(() => ({ ok: false, status: 0, data: {} }))
  claimRequests.set(key, request)
  return request
}

export default function ClaimPage() {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ClaimResult | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const sessionId = params.get('session_id')
    const code = params.get('code')
    if (!sessionId && !code) {
      setError(t('claim.invalid'))
      setLoading(false)
      return
    }

    const key = sessionId ? `session:${sessionId}` : `code:${code}`
    void requestClaim(
      key,
      sessionId ? '/api/v1/claims/stripe' : '/api/v1/claims/code',
      sessionId ? { sessionId } : { code }
    ).then((outcome) => {
      if (outcome.ok && outcome.data.apiKey) {
        setResult(outcome.data as ClaimResult)
      } else if (outcome.status === 404 || outcome.status === 409) {
        setError(t('claim.expired'))
      } else {
        setError(outcome.data.error || t('claim.invalid'))
      }
      setLoading(false)
    })
  }, [t])

  const copy = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard unavailable */
    }
  }, [])

  const mcpConfig = result
    ? JSON.stringify(
        {
          mcpServers: {
            actora: {
              url: `${GATEWAY_URL}/mcp`,
              headers: { 'X-Api-Key': result.apiKey },
            },
          },
        },
        null,
        2
      )
    : ''

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <Header />
      <main className="max-w-2xl mx-auto px-6 py-16">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-accent-cyan/10 flex items-center justify-center mx-auto mb-4">
            <KeyRound className="w-6 h-6 text-accent-cyan" />
          </div>
          <h1 className="heading-lg mb-2">{t('claim.title')}</h1>
          <p className="body text-text-secondary">{t('claim.subtitle')}</p>
        </div>

        {loading && (
          <div className="glass-card p-8 flex items-center justify-center gap-3 text-text-secondary">
            <Loader2 className="w-5 h-5 animate-spin" /> {t('claim.loading')}
          </div>
        )}

        {!loading && error && (
          <div className="glass-card p-8 space-y-4 text-center">
            <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
            <p className="text-sm text-text-secondary">{error}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/plans" className="btn-primary text-sm px-4 py-2">{t('claim.buyPlan')}</Link>
              <Link href="/marketplace" className="btn-secondary text-sm px-4 py-2">{t('claim.backMarket')}</Link>
            </div>
          </div>
        )}

        {!loading && result && (
          <div className="space-y-6">
            <section className="glass-card p-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">{t('claim.apiKeyTitle')}</h2>
                {result.email && <span className="text-xs text-text-muted">{result.email}</span>}
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono break-all">
                  {result.apiKey}
                </code>
                <button
                  onClick={() => copy(result.apiKey)}
                  className="p-2 rounded-lg hover:bg-white/5 text-text-muted transition-colors"
                  title={copied ? t('claim.copied') : t('claim.copy')}
                >
                  {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-amber-400 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('claim.once')}
              </p>
            </section>

            <section className="glass-card p-6 space-y-3">
              <h2 className="text-sm font-semibold">{t('claim.configTitle')}</h2>
              <p className="text-xs text-text-secondary">{t('claim.configHint')}</p>
              <div className="relative">
                <pre className="px-3 py-2 bg-black/20 border border-white/5 rounded-lg text-[11px] font-mono overflow-x-auto">
                  {mcpConfig}
                </pre>
                <button
                  onClick={() => copy(mcpConfig)}
                  className="absolute top-2 right-2 p-1.5 rounded-md hover:bg-white/10 text-text-muted"
                  title={t('claim.copy')}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>

            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/marketplace" className="btn-primary text-sm px-5 py-2.5">{t('claim.backMarket')}</Link>
              <Link href="/plans" className="btn-secondary text-sm px-5 py-2.5">{t('claim.buyPlan')}</Link>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
