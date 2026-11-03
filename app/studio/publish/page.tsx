// app/studio/publish/page.tsx — Step 4: Review & Publish
'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { Check, Upload, Loader2, AlertCircle, ExternalLink, Store } from 'lucide-react'
import { useStudio } from '@/components/studio/StudioContext'
import { getExplorerTxUrl } from '@/lib/contract-addresses'

/** 中心化发布把 `central-<id>` 写进 txHash；它不是链上交易，不能拼 explorer 链接。 */
const CENTRAL_TX_PREFIX = 'central-'
const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/

export default function PublishPage() {
  const router = useRouter()
  const { t } = useTranslation()
  const {
    form, publishing, error, keyWarning, txHash, ipfsHash, isConnected, isConfirming,
    publish, publishChain, publishCurrency,
    publishedAgentId, publishedChain, listingBusy, listingError, listingResult, listToMarket,
  } = useStudio()

  const centralAgentId = txHash?.startsWith(CENTRAL_TX_PREFIX) ? txHash.slice(CENTRAL_TX_PREFIX.length) : null
  const isOnChainTx = Boolean(txHash && TX_HASH_RE.test(txHash))

  // 草稿守卫：本页是 Review 步骤，依赖前面三步填的表单。直接输入 URL 会拿到
  // 「字段全为 —、按钮禁用」的空态，因此没有草稿（未填名称且未发布）时回到第 1 步。
  const hasDraft = Boolean(txHash || form.name.trim())
  useEffect(() => { if (!hasDraft) router.replace('/studio/basics') }, [hasDraft, router])
  if (!hasDraft) return null

  return (
    <>
      <div className="glass-card p-6 space-y-5">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Check className="w-5 h-5 text-green-400" /> {t('studio.reviewTitle')}
        </h2>

        <div className="p-5 rounded-xl bg-white/3 border border-white/5 space-y-3">
          {[
            { label: t('studio.reviewName'), value: form.name || '—' },
            { label: t('studio.reviewDesc'), value: form.description || '—' },
            { label: t('studio.reviewSkills'), value: form.skills.length ? `${form.skills.length} skills` : t('studio.reviewSkillsNone') },
            { label: t('studio.reviewPricing'), value: form.price ? `${form.price} ${publishCurrency} (${form.pricingType})` : '—' },
            { label: t('studio.reviewTags'), value: form.tags.length ? form.tags.join(', ') : '—' },
          ].map(row => (
            <div key={row.label} className="flex justify-between text-sm">
              <span className="text-text-muted">{row.label}</span>
              <span className="text-text-primary font-medium">{row.value}</span>
            </div>
          ))}
          <div className="pt-3 border-t border-white/5 flex justify-between text-sm">
            <span className="text-text-muted">{t('studio.reviewEncryption')}</span><span className="text-accent-purple font-medium">{t('studio.reviewEncryptionVal')}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-text-muted">{t('studio.reviewStorage')}</span><span className="text-accent-cyan font-medium">{t('studio.reviewStorageVal')}</span>
          </div>
        </div>

        {!isConnected && (
          <div className="p-4 rounded-xl bg-yellow-400/5 border border-yellow-400/10 text-sm text-yellow-400/80 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {t('studio.connectToPublish')}
          </div>
        )}

        {keyWarning && (
          <div className="p-4 rounded-xl bg-yellow-400/5 border border-yellow-400/10 text-sm text-yellow-400/80 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{keyWarning}</span>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400">{error}</div>
        )}

        {txHash && (
          <div className="p-4 rounded-xl bg-green-400/5 border border-green-400/10">
            <div className="text-sm text-green-400 font-medium mb-1">{t('studio.publishedTitle')}</div>
            {ipfsHash && <div className="text-xs text-text-muted">{t('studio.ipfsLabel')} {ipfsHash}</div>}
            {centralAgentId && (
              <div className="text-xs text-text-muted mt-1">{t('studio.centralAgentId', { id: centralAgentId })}</div>
            )}
            {isOnChainTx && (
              <a href={getExplorerTxUrl(publishChain, txHash!)} target="_blank" rel="noopener noreferrer" className="text-xs text-accent-cyan flex items-center gap-1 mt-1 hover:underline">
                {t('studio.viewExplorer')} <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {/* 上架是发布之外的一步：发布只产出 Agent，市场分发需要显式点击。 */}
            {publishedChain ? (
              <div className="mt-3 pt-3 border-t border-green-400/10 space-y-2">
                <div className="text-xs text-text-muted">
                  {publishedAgentId
                    ? t('studio.listingAgentId', { id: publishedAgentId, chain: publishedChain })
                    : t('studio.listingResolving')}
                </div>
                {publishedChain === 'central' && (
                  <p className="text-[11px] text-yellow-400/80">{t('studio.marketCentralNote')}</p>
                )}
                <button
                  onClick={() => void listToMarket()}
                  disabled={listingBusy || !publishedAgentId}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm bg-accent-purple/15 text-accent-purple border border-accent-purple/20 hover:bg-accent-purple/20 transition-colors disabled:opacity-40"
                >
                  {listingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Store className="w-4 h-4" />}
                  {listingBusy ? t('studio.listingBusy') : t('studio.listToMarket')}
                </button>

                {listingResult?.status === 'live' && (
                  <p className="text-xs text-green-400">{t('studio.listingLive')}</p>
                )}
                {listingResult?.status === 'platform' && (
                  <p className="text-xs text-green-400">{t('studio.listingPlatform')}</p>
                )}
                {listingResult?.status === 'failed' && (
                  <p className="text-xs text-yellow-400">
                    {t('studio.listingProbeFailed', { retryAfter: listingResult.retryAfter ?? '—' })}
                  </p>
                )}
                {listingError && <p className="text-xs text-red-400">{listingError}</p>}

                <p className="text-[11px] text-text-muted">{t('studio.listingFootnote')}</p>
                <Link
                  href={`/studio/test?chain=${publishedChain}${publishedAgentId ? `&agentId=${publishedAgentId}` : ''}`}
                  className="inline-block text-[11px] text-accent-purple hover:underline"
                >
                  {t('studio.testTitle')} →
                </Link>
                <Link
                  href={`/user/agent-claim?chain=${publishedChain}${publishedAgentId ? `&agentId=${publishedAgentId}` : ''}`}
                  className="inline-block text-[11px] text-accent-cyan hover:underline"
                >
                  {t('studio.listingManageLink')}
                </Link>
              </div>
            ) : null}
          </div>
        )}

        <div className="flex gap-3">
          <button onClick={() => router.push('/studio/encrypt')}
            className="btn-secondary text-sm px-4 py-2 flex-1">← {t('studio.back')}</button>
          <button onClick={publish}
            disabled={publishing || isConfirming || !isConnected || !form.name}
            className="flex-1 btn-primary py-3 bg-gradient-to-r from-accent-purple to-accent-cyan disabled:opacity-30 text-base flex items-center justify-center gap-2">
            {publishing ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('studio.publishing')}</> :
             isConfirming ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('studio.confirming')}</> :
             <><Upload className="w-4 h-4" /> {t('studio.publishBtn')}</>}
          </button>
        </div>
      </div>
    </>
  )
}
