// ---------------------------------------------------------------------------
// app/user/agent-claim/page.tsx — P2.6 认领 + 上架
// ---------------------------------------------------------------------------
// 四步：
//   1) 连接钱包并选择链 / 输入 agentId
//   2) 查询链上 owner / agentWallet，签名认领
//   3) 认领后提交上架（endpoint / 协议 / 标签 / 定价 / 可见性）
//   4) 收款地址（072）：按次付费 / 订阅 x402 的收款方，置空即撤回收款意图
//
// 未完成 agentWallet 重绑（getAgentWallet != owner）时后端 409
// WALLET_NOT_BOUND，页面直接给出「去重绑」入口。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useAgentClaim } from '@/hooks/useAgentClaim'
import { useAgentListing, type ListingPricingType, type ListingProtocol, type ListingVisibility } from '@/hooks/useAgentListing'
import { AgentPayoutCard } from '@/components/agent/AgentPayoutCard'
import { isWalletBound, useAgentWalletRebind } from '@/hooks/useAgentWalletRebind'
import { PUBLIC_CHAINS, type SubscriptionChainKey } from '@/lib/contract-addresses'
import { GATEWAY_URL } from '@/lib/gateway'

const CLAIM_ERROR_KEYS: Record<string, string> = {
  WALLET_NOT_CONNECTED: 'agentClaim.errWalletNotConnected',
  WRONG_CHAIN: 'agentClaim.errWrongChain',
  INVALID_AGENT_ID: 'agentClaim.errInvalidAgentId',
  NOT_CANDIDATE: 'agentClaim.errNotCandidate',
  NOT_OWNER: 'agentClaim.errNotOwner',
  ALREADY_CLAIMED: 'agentClaim.errAlreadyClaimed',
  CHALLENGE_INVALID: 'agentClaim.errChallengeInvalid',
  BAD_SIGNATURE: 'agentClaim.errBadSignature',
  USER_REJECTED: 'agentClaim.errUserRejected',
  SIGN_FAILED: 'agentClaim.errSignFailed',
  INTERNAL: 'agentClaim.errInternal',
  NETWORK: 'agentClaim.errNetwork',
}

const LISTING_ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentListing.errUnauthorized',
  NOT_CLAIMED: 'agentListing.errNotClaimed',
  NO_WALLET: 'agentListing.errNoWallet',
  NOT_OWNER: 'agentListing.errNotOwner',
  WALLET_NOT_BOUND: 'agentListing.errWalletNotBound',
  PROBE_FAILED: 'agentListing.errProbeFailed',
  RETRY_TOO_SOON: 'agentListing.errRetryTooSoon',
  INVALID_LISTING: 'agentListing.errInvalidListing',
  INVALID_AGENT_ID: 'agentListing.errInvalidAgentId',
  LISTING_NOT_FOUND: 'agentListing.errNotFound',
  NETWORK: 'agentListing.errNetwork',
  INTERNAL: 'agentListing.errInternal',
}

function errKey(map: Record<string, string>, code: string | null, fallback: string): string {
  if (!code) return fallback
  return map[code] ?? fallback
}

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

function StepHeading({ index, title, desc }: { index: number; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-7 h-7 rounded-full bg-accent-purple/15 text-accent-purple text-sm font-semibold flex items-center justify-center flex-shrink-0">
        {index}
      </span>
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="text-xs text-text-muted mt-0.5">{desc}</p>
      </div>
    </div>
  )
}

/** 把后端 ISO retry_after 转成本地可读时间。 */
function formatRetryAfter(value: string | null, fallback: string): string {
  if (!value) return fallback
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString()
}

export default function AgentClaimPage() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const { accessToken } = useGatewayAuth(GATEWAY_URL)

  const [chain, setChain] = useState<SubscriptionChainKey>('bsc')
  const [agentIdInput, setAgentIdInput] = useState('')
  const [committedId, setCommittedId] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Studio 发布成功页跳转过来时会带 ?chain=&agentId=，直接定位到该 Agent。
  // 放在 effect 里读 location，避免 SSR/CSR 首屏不一致（hydration mismatch）。
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const qChain = params.get('chain')
    const qAgentId = params.get('agentId') ?? ''
    if (qChain && (PUBLIC_CHAINS as readonly string[]).includes(qChain)) {
      setChain(qChain as SubscriptionChainKey)
    }
    if (/^\d+$/.test(qAgentId)) {
      setAgentIdInput(qAgentId)
      setCommittedId(qAgentId)
    }
  }, [])

  const {
    owner,
    agentWallet,
    isLoading: isLoadingWallet,
    error: walletError,
    refetch: refetchWallet,
  } = useAgentWalletRebind(committedId, chain)

  const {
    status,
    isClaimed,
    isLoadingStatus,
    isClaiming,
    error: claimError,
    claim,
    refetchStatus,
  } = useAgentClaim(chain, committedId)

  const {
    listing,
    isLoading: isLoadingListing,
    isSubmitting,
    isProbing,
    retryAfter,
    submit,
    delist,
    probe,
    refetch: refetchListing,
  } = useAgentListing(chain, committedId, accessToken)

  const [endpoint, setEndpoint] = useState('')
  const [protocol, setProtocol] = useState<ListingProtocol>('a2a')
  const [tags, setTags] = useState('')
  const [visibility, setVisibility] = useState<ListingVisibility>('public')
  const [pricingType, setPricingType] = useState<ListingPricingType | ''>('')
  const [priceWei, setPriceWei] = useState('')
  const [paymentLinkUrl, setPaymentLinkUrl] = useState('')

  useEffect(() => {
    if (!listing) return
    setEndpoint(listing.endpoint ?? '')
    setProtocol(listing.protocol ?? 'a2a')
    setTags((listing.tags ?? []).join(', '))
    setVisibility(listing.visibility ?? 'public')
    setPricingType(listing.pricing_type ?? '')
    setPriceWei(listing.price_wei ?? '')
    setPaymentLinkUrl(listing.payment_link_url ?? '')
  }, [listing])

  const isOwner = useMemo(
    () => Boolean(owner && address && owner.toLowerCase() === address.toLowerCase()),
    [owner, address],
  )
  const walletBound = isWalletBound(owner, agentWallet)
  const listingErrorCode = actionError

  const run = async (fn: () => Promise<unknown>, successKey: string) => {
    setActionError(null)
    setNotice(null)
    try {
      await fn()
      setNotice(t(successKey))
      if (committedId) {
        void refetchStatus()
        void refetchListing()
        void refetchWallet()
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'INTERNAL')
    }
  }

  const handleSubmitListing = () => run(
    () => submit({
      endpoint: endpoint.trim(),
      protocol,
      tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      visibility,
      pricingType,
      priceWei: priceWei.trim(),
      paymentLinkUrl: paymentLinkUrl.trim(),
    }),
    'agentListing.successSaved',
  )

  const handleDelist = () => run(delist, 'agentListing.successDelisted')
  const handleProbe = () => run(() => probe(), 'agentListing.successProbed')

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
        <div>
          <h1 className="heading-md">{t('agentClaim.title')}</h1>
          <p className="body text-text-secondary mt-1">{t('agentClaim.subtitle')}</p>
        </div>

        {!isConnected ? (
          <div className="glass-card p-10 text-center">
            <AlertCircle className="w-14 h-14 text-accent-purple/40 mx-auto mb-4" />
            <p className="body text-text-muted">{t('agentClaim.connectHint')}</p>
          </div>
        ) : (
          <>
            {/* Step 1 — 链 + agentId */}
            <div className="glass-card p-6 space-y-4">
              <StepHeading index={1} title={t('agentClaim.stepQuery')} desc={t('agentClaim.stepQueryDesc')} />
              <div className="flex flex-wrap gap-2">
                {PUBLIC_CHAINS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setChain(c)}
                    className={`px-4 py-2 rounded-lg text-sm border transition-colors ${
                      chain === c
                        ? 'border-accent-purple text-text-primary bg-accent-purple/10'
                        : 'border-white/10 text-text-muted hover:text-text-secondary'
                    }`}
                  >
                    {c === 'bsc' ? 'BSC' : c === 'ethereum' ? 'Ethereum' : 'Base'}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={agentIdInput}
                  onChange={(e) => setAgentIdInput(e.target.value)}
                  inputMode="numeric"
                  placeholder={t('agentClaim.agentIdPlaceholder')}
                  className="input flex-1"
                />
                <button
                  onClick={() => {
                    setActionError(null)
                    setNotice(null)
                    setCommittedId(agentIdInput.trim())
                  }}
                  disabled={!agentIdInput.trim() || isLoadingWallet || isLoadingStatus}
                  className="btn-primary text-sm py-2"
                >
                  {isLoadingWallet || isLoadingStatus
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <Search className="w-4 h-4" />}
                  {t('agentClaim.check')}
                </button>
              </div>
              <p className="text-xs text-text-muted">
                {t('agentClaim.connectedAs', { address: address ? shortAddress(address) : '' })}
              </p>
            </div>

            {/* Step 2 — 链上状态 + 认领 */}
            {committedId && (
              <div className="glass-card p-6 space-y-4">
                <StepHeading index={2} title={t('agentClaim.stepClaim')} desc={t('agentClaim.stepClaimDesc')} />

                {walletError === 'agentNotFound' ? (
                  <p className="text-sm text-text-muted">{t('agentClaim.agentNotFound')}</p>
                ) : owner ? (
                  <>
                    <div className="space-y-1 text-xs text-text-muted">
                      <div className="break-all">{t('agentClaim.owner')}: <span className="text-text-primary">{owner}</span></div>
                      <div className="break-all">
                        {t('agentClaim.agentWallet')}:{' '}
                        <span className="text-text-primary">{agentWallet ?? t('agentClaim.unset')}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-sm">
                      {walletBound ? (
                        <CheckCircle2 className="w-4 h-4 text-green-400" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-yellow-400" />
                      )}
                      <span>{walletBound ? t('agentClaim.walletBound') : t('agentClaim.walletUnbound')}</span>
                      {!walletBound && (
                        <Link href="/user/agent-wallets" className="text-xs text-accent-cyan hover:underline inline-flex items-center gap-1">
                          {t('agentClaim.goRebind')} <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-sm">
                      {isClaimed
                        ? <CheckCircle2 className="w-4 h-4 text-green-400" />
                        : <ShieldCheck className="w-4 h-4 text-text-muted" />}
                      <span>{isClaimed ? t('agentClaim.claimed') : t('agentClaim.notClaimed')}</span>
                      {isClaimed && status?.ownerAddress && (
                        <span className="text-xs text-text-muted break-all">
                          {t('agentClaim.claimedBy', { address: shortAddress(status.ownerAddress) })}
                        </span>
                      )}
                    </div>

                    {!isClaimed && (
                      <div className="space-y-2 pt-2 border-t border-white/5">
                        <button
                          onClick={() => run(claim, 'agentClaim.claimSuccess')}
                          disabled={isClaiming || !isOwner}
                          className="btn-primary text-sm py-2"
                        >
                          {isClaiming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
                          {isClaiming ? t('agentClaim.claiming') : t('agentClaim.claim')}
                        </button>
                        <p className="text-xs text-text-muted">
                          {isOwner ? t('agentClaim.signHint') : t('agentClaim.errNotOwner')}
                        </p>
                      </div>
                    )}

                    {claimError && (
                      <p className="text-xs text-red-400">
                        {t(errKey(CLAIM_ERROR_KEYS, claimError, 'agentClaim.errGeneric'), { error: claimError })}
                      </p>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {/* Step 3 — 上架 */}
            {committedId && isClaimed && (
              <div className="glass-card p-6 space-y-4">
                <StepHeading index={3} title={t('agentListing.title')} desc={t('agentListing.subtitle')} />

                <div className="flex items-center gap-2 text-xs text-text-muted">
                  {isLoadingListing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t('agentListing.status')}: </span>
                  <span className={`px-2 py-0.5 rounded-full ${
                    listing?.status === 'live'
                      ? 'bg-green-400/10 text-green-400'
                      : listing?.status === 'failed'
                        ? 'bg-red-400/10 text-red-400'
                        : 'bg-white/5 text-text-muted'
                  }`}>
                    {listing?.status
                      ? t(`agentListing.status_${listing.status}`)
                      : t('agentListing.status_none')}
                  </span>
                  {listing && (
                    <button onClick={() => void refetchListing()} className="ml-auto hover:text-text-secondary">
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-text-muted">{t('agentListing.endpoint')}</label>
                  <input
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder={t('agentListing.endpointPlaceholder')}
                    className="input w-full font-mono text-xs"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="text-xs text-text-muted">{t('agentListing.protocol')}</label>
                    <select value={protocol} onChange={(e) => setProtocol(e.target.value as ListingProtocol)} className="input w-full">
                      <option value="a2a">a2a</option>
                      <option value="mcp">mcp</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-text-muted">{t('agentListing.visibility')}</label>
                    <select value={visibility} onChange={(e) => setVisibility(e.target.value as ListingVisibility)} className="input w-full">
                      <option value="public">{t('agentListing.visibility_public')}</option>
                      <option value="unlisted">{t('agentListing.visibility_unlisted')}</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-text-muted">{t('agentListing.tags')}</label>
                  <input
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder={t('agentListing.tagsPlaceholder')}
                    className="input w-full"
                  />
                  <p className="text-xs text-text-muted">{t('agentListing.tagsHint')}</p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="text-xs text-text-muted">{t('agentListing.pricingType')}</label>
                    <select
                      value={pricingType}
                      onChange={(e) => setPricingType(e.target.value as ListingPricingType | '')}
                      className="input w-full"
                    >
                      <option value="">{t('agentListing.pricing_none')}</option>
                      <option value="subscription">{t('agentListing.pricing_subscription')}</option>
                      <option value="per_call">{t('agentListing.pricing_per_call')}</option>
                      <option value="free">{t('agentListing.pricing_free')}</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-text-muted">{t('agentListing.priceWei')}</label>
                    <input
                      value={priceWei}
                      onChange={(e) => setPriceWei(e.target.value)}
                      inputMode="numeric"
                      placeholder={t('agentListing.priceWeiPlaceholder')}
                      className="input w-full font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-text-muted">{t('agentListing.paymentLink')}</label>
                  <input
                    value={paymentLinkUrl}
                    onChange={(e) => setPaymentLinkUrl(e.target.value)}
                    placeholder={t('agentListing.paymentLinkPlaceholder')}
                    className="input w-full font-mono text-xs"
                  />
                  <p className="text-xs text-text-muted">{t('agentListing.paymentLinkHint')}</p>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
                  <button
                    onClick={handleSubmitListing}
                    disabled={isSubmitting || !endpoint.trim()}
                    className="btn-primary text-sm py-2"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    {isSubmitting ? t('agentListing.submitting') : t('agentListing.submit')}
                  </button>
                  {listing && (
                    <>
                      <button onClick={handleProbe} disabled={isProbing} className="btn-secondary text-sm py-2">
                        {isProbing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                        {isProbing ? t('agentListing.probing') : t('agentListing.probe')}
                      </button>
                      {listing.status !== 'delisted' && (
                        <button onClick={handleDelist} disabled={isSubmitting} className="btn-secondary text-sm py-2 text-red-400">
                          {t('agentListing.delist')}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {listingErrorCode && (
                  <p className="text-xs text-red-400">
                    {t(errKey(LISTING_ERROR_KEYS, listingErrorCode, 'agentListing.errGeneric'), { error: listingErrorCode })}
                  </p>
                )}
                {retryAfter && (
                  <p className="text-xs text-yellow-400">
                    {t('agentListing.retryAfter', { time: formatRetryAfter(retryAfter, retryAfter) })}
                  </p>
                )}
                {notice && (
                  <p className="text-xs text-green-400 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {notice}
                  </p>
                )}
              </div>
            )}

            {/* Step 4 — 收款地址（072） */}
            {committedId && isClaimed && (
              <div className="glass-card p-6 space-y-4">
                <StepHeading index={4} title={t('agentPayout.title')} desc={t('agentPayout.subtitle')} />
                <AgentPayoutCard chain={chain} agentId={Number(committedId)} accessToken={accessToken} />
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  )
}
