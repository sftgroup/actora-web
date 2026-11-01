// ---------------------------------------------------------------------------
// Actora — 定价卡（开发者控制台）
// ---------------------------------------------------------------------------
// 只改定价意图：调 `PUT /api/v1/agent-listings/:chain/:agentId/pricing`，
// 不重新探活、不动端点。
//
// 语义：`pricing_type='per_call'` 且单价 > 0 时，网关的 402 报价改用该单价
// （见 gateway/src/services/per-call-price.ts）；否则回退平台全局单价。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Loader2, Tag } from 'lucide-react'
import { formatUnits, parseUnits } from 'viem'
import { useAgentListing, type ListingPricingType } from '@/hooks/useAgentListing'
import { NATIVE_SYMBOL, type SubscriptionChainKey } from '@/lib/contract-addresses'

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentPricing.errUnauthorized',
  NOT_OWNER: 'agentPricing.errNotOwner',
  NOT_CLAIMED: 'agentPricing.errNotClaimed',
  LISTING_NOT_FOUND: 'agentPricing.errNotListed',
  INVALID_AGENT_ID: 'agentPricing.errNotListed',
  PRICING_UNSUPPORTED: 'agentPricing.errUnsupported',
  INVALID_PRICING: 'agentPricing.errInvalidPrice',
  NETWORK: 'agentPricing.errNetwork',
  INTERNAL: 'agentPricing.errInternal',
}

export function AgentPricingCard({
  chain,
  agentId,
  accessToken,
}: {
  chain: SubscriptionChainKey
  agentId: number | null
  accessToken: string | null
}) {
  const { t } = useTranslation()
  const { listing, isLoading, isSubmitting, savePricing } = useAgentListing(chain, agentId, accessToken)

  const [pricingType, setPricingType] = useState<ListingPricingType | ''>('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const symbol = NATIVE_SYMBOL[chain] ?? 'BNB'
  const needsPrice = pricingType === 'per_call' || pricingType === 'subscription'
  const central = typeof agentId === 'number' && agentId < 0

  useEffect(() => {
    setPricingType((listing?.pricing_type ?? '') as ListingPricingType | '')
    setPrice(listing?.price_wei ? formatUnits(BigInt(listing.price_wei), 18) : '')
  }, [listing?.pricing_type, listing?.price_wei])

  const handleSave = async () => {
    setError(null)
    setNotice(null)

    let priceWei = ''
    if (needsPrice && price.trim()) {
      try {
        priceWei = parseUnits(price.trim(), 18).toString()
      } catch {
        setError('INVALID_PRICING')
        return
      }
    }
    if (pricingType === 'per_call' && (!priceWei || BigInt(priceWei) <= BigInt(0))) {
      setError('INVALID_PRICING')
      return
    }

    try {
      await savePricing({ pricingType, priceWei })
      setNotice(t('agentPricing.successSaved'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'INTERNAL')
    }
  }

  const currentPerCall =
    listing?.pricing_type === 'per_call' && listing.price_wei && BigInt(listing.price_wei) > BigInt(0)
      ? `${formatUnits(BigInt(listing.price_wei), 18)} ${symbol}`
      : null

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{t('agentPricing.effective')}: </span>
          <span className={currentPerCall ? 'text-text-primary font-mono' : 'text-yellow-400'}>
            {currentPerCall ?? t('agentPricing.effectiveUnset')}
          </span>
        </div>
        <p className="text-xs text-text-muted">{t('agentPricing.perCallHint')}</p>
      </div>

      {central ? (
        <p className="text-xs text-yellow-400">{t('agentPricing.centralUnsupported')}</p>
      ) : !isLoading && !listing ? (
        <p className="text-xs text-yellow-400">{t('agentPricing.needListing')}</p>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-xs text-text-muted">{t('agentPricing.mode')}</label>
              <select
                value={pricingType}
                onChange={(e) => {
                  setPricingType(e.target.value as ListingPricingType | '')
                  setNotice(null)
                }}
                className="input w-full"
              >
                <option value="">{t('agentPricing.none')}</option>
                <option value="per_call">{t('agentPricing.perCall')}</option>
                <option value="subscription">{t('agentPricing.subscription')}</option>
                <option value="free">{t('agentPricing.free')}</option>
              </select>
            </div>
            {needsPrice && (
              <div className="space-y-2">
                <label className="text-xs text-text-muted">{t('agentPricing.price', { symbol })}</label>
                <input
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value)
                    setNotice(null)
                  }}
                  inputMode="decimal"
                  placeholder={t('agentPricing.pricePlaceholder')}
                  className="input w-full font-mono text-xs"
                />
              </div>
            )}
          </div>

          {pricingType === 'subscription' && (
            <p className="text-xs text-text-muted">{t('agentPricing.subscriptionHint')}</p>
          )}

          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/5">
            <button
              onClick={() => void handleSave()}
              disabled={isSubmitting || !accessToken || (needsPrice && !price.trim())}
              className="btn-primary text-sm py-2"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Tag className="w-4 h-4" />}
              {isSubmitting ? t('agentPricing.saving') : t('agentPricing.save')}
            </button>
            {!accessToken && <span className="text-xs text-text-muted self-center">{t('agentPricing.loginHint')}</span>}
          </div>
        </>
      )}

      {error && (
        <p className="text-xs text-red-400">{t(ERROR_KEYS[error] ?? 'agentPricing.errInternal', { error })}</p>
      )}
      {notice && (
        <p className="text-xs text-green-400 flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" /> {notice}
        </p>
      )}
    </div>
  )
}
