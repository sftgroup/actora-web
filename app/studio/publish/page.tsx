// app/studio/publish/page.tsx — Step 4: Review & Publish
'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { Check, Upload, Loader2, AlertCircle, ExternalLink, Store } from 'lucide-react'
import { useStudio } from '@/components/studio/StudioContext'
import { validateBasics, validatePublish, validateSkills } from '@/components/studio/types'
import { getExplorerTxUrl } from '@/lib/contract-addresses'

/** 中心化发布把 `central-<id>` 写进 txHash；它不是链上交易，不能拼 explorer 链接。 */
const CENTRAL_TX_PREFIX = 'central-'
const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/

export default function PublishPage() {
  const router = useRouter()
  const { t } = useTranslation()
  const {
    form, publishing, error, keyWarning, txHash, ipfsHash, isConnected, isConfirming,
    publish, publishChain, publishCurrency, setFieldErrors,
    publishedAgentId, publishedChain, listingBusy, listingError, listingResult, listToMarket,
    listingKeyMissing, dismissListingKeyWarning, draftReady,
  } = useStudio()

  const centralAgentId = txHash?.startsWith(CENTRAL_TX_PREFIX) ? txHash.slice(CENTRAL_TX_PREFIX.length) : null
  const isOnChainTx = Boolean(txHash && TX_HASH_RE.test(txHash))

  // 本页是 Review 步骤：从后面几步回退修改后，表单可能已经非法。这里随表单实时校验，
  // 而不是只在点「发布」时拦一次（那时组件已跳走，提示条渲染不出来）。
  const issues = useMemo(() => ({
    basics: validateBasics(form),
    skills: validateSkills(form),
    pricing: validatePublish(form),
  }), [form])

  const blocking = Object.keys(issues.basics).length
    ? { path: '/studio/basics', errors: issues.basics, label: t('studio.publishFixBasics') }
    : Object.keys(issues.skills).length
      ? { path: '/studio/skills', errors: issues.skills, label: t('studio.publishFixSkills') }
      : Object.keys(issues.pricing).length
        ? { path: '/studio/encrypt', errors: issues.pricing, label: t('studio.publishFixEncrypt') }
        : null

  // 回退到对应步骤时把具体的字段错误交给 StudioContext，目标页会原地标红。
  const goFix = () => {
    if (!blocking) return
    setFieldErrors(blocking.errors)
    router.push(blocking.path)
  }

  const handlePublish = () => {
    if (blocking) {
      goFix()
      return
    }
    void publish()
  }

  // 草稿守卫：仅在**完全空表单**（直接输入 URL，上下文里没有任何填写痕迹）时回到第 1 步。
  // 不能只看名称：回退把名称清空后若也静默跳走，就绕过了本页的实时校验，用户既看不到
  // 「基本信息不完整」也拿不到字段级错误。只要有会话内痕迹就留在本页，由 blocking 提示。
  const hasDraft = Boolean(
    txHash
    || form.name.trim()
    || form.description.trim()
    || form.prompt.trim()
    || form.category
    || form.skills.length
    || form.price,
  )
  useEffect(() => {
    // 等草稿从 sessionStorage 恢复完再判断，否则刷新本页会被误判成空表单而踢回第 1 步。
    if (!draftReady) return
    if (!hasDraft) router.replace('/studio/basics')
  }, [draftReady, hasDraft, router])
  if (!draftReady || !hasDraft) return null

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
            // 按次价以美元美分上架、x402 固定 USDC 结算，Review 页继续标链原生币
            // 会让人以为按 BNB 计价；订阅价仍是发布链原生币。
            {
              label: t('studio.reviewPricing'),
              value: !form.price
                ? '—'
                : form.pricingType === 'per-use'
                  ? `$${form.price} USDC (${form.pricingType})`
                  : `${form.price} ${publishCurrency} (${form.pricingType})`,
            },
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

        {blocking && (
          <div className="p-4 rounded-xl bg-yellow-400/5 border border-yellow-400/10 text-sm text-yellow-400/80 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>{blocking.label}</p>
              <button type="button" onClick={goFix} className="text-[11px] text-accent-purple hover:underline">
                {t('studio.publishFixGo')}
              </button>
            </div>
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

                {/* 上架只保证「可被发现 + 探活通过」。真正按次调用还需要可执行的模型
                    （默认 LLM Key 或开启平台模型兜底，否则 409 developer_llm_key_required）
                    与收款地址（否则 409 x402_payee_not_configured / 详情页显示不可用）。 */}
                {listingResult?.status === 'live' && (
                  <div className="mt-2 p-3 rounded-lg bg-white/3 border border-white/5 space-y-1">
                    <p className="text-[11px] font-medium text-text-secondary">{t('studio.publishNextStepsTitle')}</p>
                    <p className="text-[11px] text-text-muted">{t('studio.publishNextStepLlm')}</p>
                    <Link href="/user/settings" className="inline-block text-[11px] text-accent-purple hover:underline">
                      {t('studio.publishNextStepLlmLink')}
                    </Link>
                    {/* 无自有 Key 的开发者走平台兜底；只能链到该 agent 的控制台，链参数不合法（central）时不展示。 */}
                    {publishedAgentId && publishedChain !== 'central' && (
                      <>
                        <p className="text-[11px] text-text-muted">{t('studio.publishNextStepPlatformLlm')}</p>
                        <Link
                          href={`/user/agents?chain=${publishedChain}&agentId=${publishedAgentId}`}
                          className="inline-block text-[11px] text-accent-purple hover:underline"
                        >
                          {t('studio.publishNextStepPlatformLlmLink')}
                        </Link>
                      </>
                    )}
                    <p className="text-[11px] text-text-muted">{t('studio.publishNextStepPayout')}</p>
                    <Link href="/user/billing" className="inline-block text-[11px] text-accent-cyan hover:underline">
                      {t('studio.publishNextStepPayoutLink')}
                    </Link>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        <div className="flex gap-3">
          <button onClick={() => router.push('/studio/encrypt')}
            className="btn-secondary text-sm px-4 py-2 flex-1">← {t('studio.back')}</button>
          <button onClick={handlePublish}
            disabled={publishing || isConfirming || !isConnected || !form.name || Boolean(blocking)}
            className="flex-1 btn-primary py-3 bg-gradient-to-r from-accent-purple to-accent-cyan disabled:opacity-30 text-base flex items-center justify-center gap-2">
            {publishing ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('studio.publishing')}</> :
             isConfirming ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('studio.confirming')}</> :
             <><Upload className="w-4 h-4" /> {t('studio.publishBtn')}</>}
          </button>
        </div>
      </div>

      {listingKeyMissing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="glass-card max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-400" /> {t('studio.listingKeyConfirmTitle')}
            </h3>
            <p className="text-sm text-text-secondary leading-relaxed">{t('studio.listingKeyConfirmBody')}</p>
            <div className="flex items-center justify-end gap-2 flex-wrap">
              <button onClick={dismissListingKeyWarning} className="btn-secondary text-sm px-4 py-2">
                {t('studio.listingKeyCancel')}
              </button>
              <Link href="/user/settings" onClick={dismissListingKeyWarning} className="btn-secondary text-sm px-4 py-2">
                {t('studio.listingKeyConfigure')}
              </Link>
              <button
                onClick={() => void listToMarket({ skipKeyCheck: true })}
                className="btn-primary text-sm px-4 py-2"
              >
                {t('studio.listingKeyContinue')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
