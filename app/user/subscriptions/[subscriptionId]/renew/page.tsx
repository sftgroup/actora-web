// app/user/subscriptions/[subscriptionId]/renew/page.tsx — Renew (Glassmorphism Dark)
'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount } from 'wagmi'
import { formatUnits } from 'viem'
import { useSubscriptionDetail, useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { resolvePayTokenMeta } from '@/lib/contract-addresses'
import { parseChainParam, type PublicChainKey } from '@/lib/chains'
import { InvalidChainNotice } from '@/components/chain/InvalidChainNotice'
import { CreditCard, AlertCircle, CheckCircle, Clock, ArrowLeft, Sparkles, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'

export default function RenewPage() {
  const { isConnected } = useAccount()
  const params = useParams(); const router = useRouter()
  const searchParams = useSearchParams()
  const subscriptionId = Number(params.subscriptionId)

  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  // 业务链只来自 URL；非法 / 缺失时直接给终止态，不挂载任何数据 hook（I3）。
  const rawChain = searchParams?.get('chain')
  const chain = parseChainParam(rawChain)

  if (!mounted) return <AppLayout><div className="flex items-center justify-center py-32"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div></AppLayout>
  if (!chain) {
    return (
      <AppLayout>
        <InvalidChainNotice raw={rawChain} basePath={`/user/subscriptions/${subscriptionId}`} />
      </AppLayout>
    )
  }

  return <AppLayout><RenewContent subscriptionId={subscriptionId} isConnected={isConnected} router={router} chain={chain} /></AppLayout>
}

function RenewContent({ subscriptionId, isConnected, router, chain }: { subscriptionId: number; isConnected: boolean; router: any; chain: PublicChainKey }) {
  const { t } = useTranslation()
  // 多链：`?chain=bsc` 由外层严格解析后传入（与详情页同口径）。
  // subscriptionId 只在链内唯一，不带链会读到别的链上的同号订阅。
  // hook 必须无条件调用（rules-of-hooks）。此前用 require() 取 hook + 三元短路调用，
  // 既触发 lint error，又让 hook 调用顺序在渲染间漂移。
  const { data: subscription, isLoading } = useSubscriptionDetail(subscriptionId, chain)
  const { agents: allAgents } = useAgentRegistry(100, 1, chain)
  const { processPayment } = useUserSubscriptions()

  const agent = allAgents?.find((a: any) => a.id === Number(subscription?.agentId))
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  if (!isConnected) {
    return <div className="max-w-2xl mx-auto text-center py-20"><AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" /><h2 className="heading-md mb-3">{t('userRenew.connectWallet')}</h2><Link href="/user/dashboard" className="btn-primary text-sm inline-block">{t('userRenew.goDashboard')}</Link></div>
  }
  if (isLoading) return <div className="flex items-center justify-center py-32"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>

  // v3 `Subscription` 结构体无 `price` 字段 —— 旧代码读的是不存在的属性（恒为 undefined ⇒ 页面恒显示 0）。
  // 计划一经创建不可变（合约只有 createPlan），订阅的实付金额即当时的计划价格，故取 `totalPaid`。
  // 计价币精度取自链上 `payToken`（USDC/USDT 6 位、原生币 18 位），不再硬编码 /1e18 + ETH。
  const payMeta = resolvePayTokenMeta(subscription?.payToken, chain)
  const priceDecimals = payMeta?.decimals ?? 18
  const priceSymbol = payMeta?.symbol ?? 'BNB'
  const price = subscription?.totalPaid ? formatUnits(subscription.totalPaid, priceDecimals) : '0'
  const endDate = subscription?.endDate ? new Date(Number(subscription.endDate) * 1000) : null

  const handleRenew = async () => {
    setIsProcessing(true); setError(null)
    try { await processPayment(subscriptionId, undefined, chain); setSuccess(true); setTimeout(() => router.push('/user/dashboard'), 2000) }
    catch (e: any) { setError(e.message || t('userRenew.renewalFailed')) }
    finally { setIsProcessing(false) }
  }

  if (success) {
    return <div className="max-w-2xl mx-auto text-center py-20"><CheckCircle className="w-16 h-16 text-green-400 mx-auto mb-4" /><h2 className="heading-md mb-2">{t('userRenew.renewed')}</h2><p className="body text-text-secondary">{t('userRenew.redirecting')}</p></div>
  }

  return (
    <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
      <Link href="/user/dashboard" className="flex items-center gap-2 text-sm text-text-muted hover:text-text-secondary w-fit"><ArrowLeft className="w-4 h-4" /> {t('userRenew.back')}</Link>

      <div className="glass-card p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-accent-purple/10 flex items-center justify-center mx-auto mb-4"><CreditCard className="w-8 h-8 text-accent-purple" /></div>
        <h1 className="heading-md mb-2">{t('userRenew.title')}</h1>
        <p className="body text-text-secondary mb-2">{agent?.metadata?.name || t('userRenew.agentNumber', { id: subscription?.agentId })}</p>
        {endDate && <p className="text-sm text-text-muted mb-6">{t('userRenew.expires', { date: endDate.toLocaleDateString() })}</p>}

        <div className="p-5 rounded-xl bg-white/3 border border-white/5 mb-6">
          <div className="text-3xl font-bold mb-1">{price} {priceSymbol}</div>
          <div className="text-xs text-text-muted">{t('userRenew.priceLabel')}</div>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-400/5 border border-red-400/10 text-sm text-red-400 mb-4">{error}</div>}

        <button onClick={handleRenew} disabled={isProcessing} className="btn-primary px-8 py-3 disabled:opacity-40">
          {isProcessing ? t('userRenew.processing') : <><Sparkles className="w-4 h-4" /> {t('userRenew.renewNow')}</>}
        </button>
      </div>
    </div>
  )
}
