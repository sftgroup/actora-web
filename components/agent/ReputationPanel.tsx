// ---------------------------------------------------------------------------
// Actora — ReputationPanel（P3.7 三层信誉展示）
// ---------------------------------------------------------------------------
// ① 付款信誉（objective）
// ② 用户评价（subjective，含写评价按钮 → canonical giveFeedback）
// ③ 样本可信度（confidence + 样本量）
//
// 数据只来自网关 reputation-lens；不展示 legacy 合约的历史评价。
// ---------------------------------------------------------------------------
'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Gauge, MessageSquare, Send, Star, Wallet } from 'lucide-react'
import { useAccount } from 'wagmi'
import type { SubscriptionChainKey } from '@/lib/contract-addresses'
import { useAgentReputation, type ReputationConfidence } from '@/hooks/useAgentReputation'
import { useGiveFeedback } from '@/hooks/useGiveFeedback'

const FEEDBACK_ERROR_KEYS: Record<string, string> = {
  walletNotConnected: 'reputation.errWalletNotConnected',
  wrongChain: 'reputation.errWrongChain',
  userRejected: 'reputation.errUserRejected',
  txFailed: 'reputation.errTxFailed',
  invalidRating: 'reputation.errInvalidRating',
  invalidAgentId: 'reputation.errInvalidAgentId',
}

const CONFIDENCE_STYLE: Record<ReputationConfidence, string> = {
  none: 'bg-white/5 text-text-muted',
  low: 'bg-red-400/10 text-red-400',
  medium: 'bg-yellow-400/10 text-yellow-400',
  high: 'bg-green-400/10 text-green-400',
}

function formatScore(value: number | null): string {
  if (value === null) return '—'
  return `${(value * 100).toFixed(1)} / 100`
}

export interface ReputationPanelProps {
  chain: SubscriptionChainKey
  agentId: number | string
}

export function ReputationPanel({ chain, agentId }: ReputationPanelProps) {
  const { t } = useTranslation()
  const { isConnected } = useAccount()
  const { data, isLoading, error, refetch } = useAgentReputation(chain, agentId)

  const [showForm, setShowForm] = useState(false)
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const feedback = useGiveFeedback({ chain, agentId, rating, comment })

  useEffect(() => {
    if (feedback.isConfirmed) {
      setSubmitted(true)
      setShowForm(false)
      setRating(0)
      setComment('')
      void refetch()
    }
  }, [feedback.isConfirmed, refetch])

  const handleSubmit = async () => {
    setSubmitted(false)
    try {
      await feedback.write()
    } catch {
      // 错误码由 hook 暴露在 feedback.error，这里只负责吞掉 rejection。
    }
  }

  const confidence = data?.confidence ?? 'none'
  const reviewCount = data?.reviewCount ?? 0
  const feedbackErrorKey = feedback.error
    ? FEEDBACK_ERROR_KEYS[feedback.error] ?? 'reputation.errGeneric'
    : null

  return (
    <div className="glass-card p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold flex items-center gap-2">
          <Gauge className="w-4 h-4 text-accent-cyan" />
          {t('reputation.onchainTitle')}
        </h2>
        {data && (
          <span className="text-xs text-text-muted">
            {t('reputation.composite')}: <span className="text-text-primary font-medium">{formatScore(data.composite)}</span>
          </span>
        )}
      </div>

      <p className="text-xs text-text-muted">{t('reputation.legacyNote')}</p>

      {isLoading && <p className="text-xs text-text-muted">{t('reputation.loading')}</p>}
      {error && (
        <p className="text-xs text-red-400 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5" /> {t('reputation.errLoad', { error })}
        </p>
      )}

      {!isLoading && !error && confidence === 'none' && (
        <p className="text-xs text-text-muted">{t('reputation.noData')}</p>
      )}

      {/* ① 付款信誉 */}
      <div className="rounded-xl bg-white/3 border border-white/5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm flex items-center gap-2">
            <Wallet className="w-4 h-4 text-accent-purple" /> {t('reputation.objective')}
          </span>
          <span className="text-lg font-semibold">
            {data?.objective === null || data?.objective === undefined
              ? t('reputation.noDataShort')
              : formatScore(data.objective)}
          </span>
        </div>
        <p className="text-xs text-text-muted mt-1">{t('reputation.objectiveDesc')}</p>
        {data && data.objectiveSampleCount > 0 && (
          <p className="text-xs text-text-muted mt-1">
            {t('reputation.sampleCount', { count: data.objectiveSampleCount })}
          </p>
        )}
      </div>

      {/* ② 用户评价 */}
      <div className="rounded-xl bg-white/3 border border-white/5 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-yellow-400" /> {t('reputation.subjective')}
          </span>
          <span className="text-lg font-semibold">
            {data?.subjective === null || data?.subjective === undefined
              ? t('reputation.noDataShort')
              : formatScore(data.subjective)}
          </span>
        </div>
        <p className="text-xs text-text-muted">{t('reputation.subjectiveDesc')}</p>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-text-muted">
            {t('reputation.reviewCount', { count: reviewCount })}
          </span>
          <button
            onClick={() => { setShowForm((v) => !v); setSubmitted(false) }}
            className="btn-secondary text-xs py-1.5 px-3"
          >
            <Star className="w-3.5 h-3.5" /> {t('reputation.writeReview')}
          </button>
        </div>

        {showForm && (
          <div className="space-y-2 pt-2 border-t border-white/5">
            {!isConnected && (
              <p className="text-xs text-text-muted">{t('reputation.errWalletNotConnected')}</p>
            )}
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setRating(n)}
                  onMouseEnter={() => setHover(n)}
                  onMouseLeave={() => setHover(0)}
                  disabled={!isConnected}
                  className="transition-transform hover:scale-110 disabled:opacity-40"
                  aria-label={t('reputation.ratingStars', { count: n })}
                >
                  <Star
                    className={`w-6 h-6 ${
                      (hover || rating) >= n ? 'text-yellow-400 fill-yellow-400' : 'text-text-muted'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder={t('reputation.commentPlaceholder')}
              className="input w-full resize-none text-sm"
            />
            <button
              onClick={handleSubmit}
              disabled={!isConnected || rating < 1 || feedback.isConfirming}
              className="btn-primary text-sm py-2 px-4 disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              {feedback.isConfirming ? t('reputation.submitting') : t('reputation.submit')}
            </button>
            {feedbackErrorKey && (
              <p className="text-xs text-red-400 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5" /> {t(feedbackErrorKey)}
              </p>
            )}
            {submitted && (
              <p className="text-xs text-green-400 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('reputation.submitted')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ③ 样本可信度 */}
      <div className="rounded-xl bg-white/3 border border-white/5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">{t('reputation.confidenceTitle')}</span>
          <span className={`px-2 py-0.5 rounded-full text-xs ${CONFIDENCE_STYLE[confidence]}`}>
            {t(`reputation.confidence_${confidence}`)}
          </span>
        </div>
        <p className="text-xs text-text-muted mt-1">
          {t('reputation.confidenceDesc')} · {t('reputation.sampleCount', { count: reviewCount })}
        </p>
        {data?.whitelistVersion !== null && data?.whitelistVersion !== undefined && (
          <p className="text-xs text-text-muted mt-1">
            {t('reputation.whitelistVersion', { version: data.whitelistVersion })}
          </p>
        )}
      </div>
    </div>
  )
}
