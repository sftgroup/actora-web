// ---------------------------------------------------------------------------
// Actora — 定价卡（开发者控制台）
// ---------------------------------------------------------------------------
// 只改定价意图：调 `PUT /api/v1/agent-listings/:chain/:agentId/pricing`，
// 不重新探活、不动端点。
//
// 语义（082）：`pricing_type='per_call'` 且单价 > 0 时，网关的 402 报价改用该
// 单价（美元美分）并按该链 USDC 精度折算最小单位；未定价的 Agent 不开放按次
// 调用（无全局兜底价）。中心化 Agent 同样可定价。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Loader2, Tag } from 'lucide-react'
import { useAgentListing, type ListingPricingType } from '@/hooks/useAgentListing'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: 'agentPricing.errUnauthorized',
  NOT_OWNER: 'agentPricing.errNotOwner',
  NOT_CLAIMED: 'agentPricing.errNotClaimed',
  LISTING_NOT_FOUND: 'agentPricing.errNotListed',
  INVALID_AGENT_ID: 'agentPricing.errNotListed',
  INVALID_PRICING: 'agentPricing.errInvalidPrice',
  NETWORK: 'agentPricing.errNetwork',
  INTERNAL: 'agentPricing.errInternal',
}

/** 美元金额 → 美分整数（拒绝 0 / 超过 2 位小数 / 非数字）。 */
function dollarsToCents(value: string): number | null {
  const text = value.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const cents = Math.round(Number(text) * 100)
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null
}

function centsToDollars(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || cents <= 0) return ''
  return (cents / 100).toFixed(2)
}

export function AgentPricingCard({
  chain,
  agentId,
  accessToken,
}: {
  chain: SubscriptionChainKey | 'central'
  agentId: number | null
  accessToken: string | null
}) {
  const { t } = useTranslation()
  const { listing, isLoading, isSubmitting, savePricing } = useAgentListing(chain, agentId, accessToken)

  const [pricingType, setPricingType] = useState<ListingPricingType | ''>('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const needsPrice = pricingType === 'per_call'

  useEffect(() => {
    setPricingType((listing?.pricing_type ?? '') as ListingPricingType | '')
    setPrice(centsToDollars(listing?.price_usd_cents))
  }, [listing?.pricing_type, listing?.price_usd_cents])

  const handleSave = async () => {
    setError(null)
    setNotice(null)

    let priceUsdCents: number | null = null
    if (needsPrice) {
      priceUsdCents = dollarsToCents(price)
      if (priceUsdCents === null) {
        setError('INVALID_PRICING')
        return
      }
    }

    try {
      await savePricing({ pricingType, priceUsdCents })
      setNotice(t('agentPricing.successSaved'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'INTERNAL')
    }
  }

  const currentPerCall =
    listing?.pricing_type === 'per_call' && typeof listing.price_usd_cents === 'number' && listing.price_usd_cents > 0
      ? `$${centsToDollars(listing.price_usd_cents)} USDC`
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
        <p className="text-xs text-text-muted">
          {t(chain === 'base' ? 'agentPricing.perCallHint' : 'agentPricing.perCallHintNonBase')}
        </p>
      </div>

      {!isLoading && !listing ? (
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
                <label className="text-xs text-text-muted">{t('agentPricing.priceUsd')}</label>
                <input
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value)
                    setNotice(null)
                  }}
                  inputMode="decimal"
                  placeholder={t('agentPricing.priceUsdPlaceholder')}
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
