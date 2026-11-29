// app/start/page.tsx — 显式身份选择：发布 Agent / 接入 API
// ---------------------------------------------------------------------------
// 注册/登录前先让用户明确选路径，避免「接入方注册完、没买套餐，一调就失败」
// 被误判为系统故障。发布路径只是分流到沙盒/Studio；接入路径用
// intent='partner' 签名，首次自动建 partner 租户并一次性返回 API Key。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, Boxes, Check, Copy, ExternalLink, KeyRound, Loader2 } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { WalletConnect } from '@/components/wallet/WalletConnect'
import { usePartnerGatewayAuth } from '@/hooks/usePartnerGatewayAuth'

export default function StartPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { isConnected, isLoading, error, context, authenticate } = usePartnerGatewayAuth({ intent: 'partner' })
  const [copied, setCopied] = useState(false)

  const apiKey = context?.apiKey ?? null
  const plan = context?.plan ?? null

  // 已有 partner 租户但没有有效套餐：直接强制去套餐页。
  // 新租户先展示一次性 API Key，避免跳转导致 Key 丢失（下一页给购买 CTA）。
  useEffect(() => {
    if (context && !plan && !apiKey) router.replace('/user/billing')
  }, [context, plan, apiKey, router])

  const copyKey = async () => {
    if (!apiKey) return
    await navigator.clipboard.writeText(apiKey)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="min-h-screen bg-bg text-text-primary">
      <Header />
      <main className="max-w-4xl mx-auto px-6 py-16">
        <div className="text-center mb-10">
          <h1 className="heading-lg mb-3">{t('start.title')}</h1>
          <p className="body text-text-secondary max-w-xl mx-auto">{t('start.subtitle')}</p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* ── 发布 Agent ─────────────────────────────────────────── */}
          <section className="glass-card p-8 flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent-purple/10 flex items-center justify-center">
                <Boxes className="w-5 h-5 text-accent-purple" />
              </div>
              <h2 className="text-lg font-semibold">{t('start.publisherTitle')}</h2>
            </div>
            <p className="body text-text-secondary flex-1">{t('start.publisherDesc')}</p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/sandbox" className="btn-primary text-sm px-5 py-2.5 justify-center">
                {t('start.publisherSandbox')}
              </Link>
              <Link href="/studio" className="btn-secondary text-sm px-5 py-2.5 justify-center">
                {t('start.publisherStudio')}
              </Link>
            </div>
          </section>

          {/* ── 接入 API ───────────────────────────────────────────── */}
          <section className="glass-card p-8 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent-cyan/10 flex items-center justify-center">
                <KeyRound className="w-5 h-5 text-accent-cyan" />
              </div>
              <h2 className="text-lg font-semibold">{t('start.apiTitle')}</h2>
            </div>
            <p className="body text-text-secondary">{t('start.apiDesc')}</p>

            {!isConnected && (
              <div className="space-y-3">
                <p className="text-sm text-text-muted">{t('start.apiConnectHint')}</p>
                <WalletConnect />
              </div>
            )}

            {isConnected && !context && (
              <div className="space-y-2">
                <button
                  onClick={() => authenticate()}
                  disabled={isLoading}
                  className="btn-primary w-full py-2.5 flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  {isLoading ? t('start.apiGenerating') : t('start.apiGenerate')}
                </button>
                {error && <p className="text-sm text-red-400">{error}</p>}
              </div>
            )}

            {context && (
              <div className="space-y-3">
                {apiKey ? (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-text-secondary">{t('start.apiKeyTitle')}</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono break-all">
                        {apiKey}
                      </code>
                      <button
                        onClick={copyKey}
                        className="p-2 rounded-lg hover:bg-white/5 text-text-muted transition-colors"
                        title={copied ? t('start.copied') : t('start.copy')}
                      >
                        {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[11px] text-amber-400">{t('start.apiKeyOnce')}</p>
                  </div>
                ) : (
                  <p className="text-sm text-text-muted">{t('start.apiExisting')}</p>
                )}

                {!plan && (
                  <p className="text-xs text-amber-400 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {t('start.apiNoPlan')}
                  </p>
                )}

                {!plan && (
                  <Link href="/user/billing" className="btn-primary w-full py-2.5 justify-center">
                    {apiKey ? t('start.continueToBilling') : t('start.viewPlans')}
                  </Link>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm pt-1">
                  <Link href="/user/billing" className="text-accent-cyan hover:underline inline-flex items-center gap-1">
                    {t('start.viewPlans')} <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link href="/user/settings" className="text-accent-cyan hover:underline">
                    {t('start.configureKey')}
                  </Link>
                  <Link href="/docs/sdk" className="text-text-muted hover:text-text-secondary inline-flex items-center gap-1">
                    {t('start.readApiDocs')} <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </section>
        </div>

        <p className="mt-8 text-center text-sm text-text-muted">
          <Link href="/plans" className="text-accent-cyan hover:underline">{t('start.noWallet')}</Link>
        </p>
      </main>
    </div>
  )
}
