// ---------------------------------------------------------------------------
// Actora — AgentTransferCard（O1）
// ---------------------------------------------------------------------------
// 仅 owner 可见。两步确认后调用 canonical IdentityRegistry 的
// `safeTransferFrom` 转移 agent NFT。
// 转移会触发两件事（UI 必须显式告知）：
//   1. `agentWallet` 被合约清空 → 新 owner 必须重绑，否则上架与订阅收款地址解析失效；
//   2. 声誉、订阅、A2A 任务绑 agentId，随 NFT 一起转移。
// 成功后给出「去重绑」入口（带 chain / agentId 预填），由新 owner 自行连接。
// ---------------------------------------------------------------------------
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react'
import { useAgentTransfer } from '@/hooks/useAgentTransfer'
import { getExplorerTxUrl, type SubscriptionChainKey } from '@/lib/contract-addresses'

const CHAIN_LABEL: Record<string, string> = {
  bsc: 'BSC',
  ethereum: 'Ethereum',
  base: 'Base',
}

/** hook / 合约错误码 → i18n key（未知错误走通用文案）。 */
const ERROR_KEYS: Record<string, string> = {
  invalidAgentId: 'agentTransfer.errInvalidAgentId',
  invalidRecipient: 'agentTransfer.errInvalidRecipient',
  selfTransfer: 'agentTransfer.errSelfTransfer',
  notOwner: 'agentTransfer.errNotOwner',
  agentNotFound: 'agentTransfer.errAgentNotFound',
  walletNotConnected: 'agentTransfer.errWalletNotConnected',
}

export function AgentTransferCard({ chain, agentId }: { chain: SubscriptionChainKey; agentId: number }) {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const {
    owner,
    isTransferring,
    transactionHash,
    isConfirming,
    isConfirmed,
    transferTo,
  } = useAgentTransfer(agentId, chain)

  const [recipient, setRecipient] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const isOwner = !!owner && !!address && owner.toLowerCase() === address.toLowerCase()
  // 转移确认后链上 owner 已是接收方：此时仍要给发起人展示成功态与重绑入口
  const justTransferred = isConfirmed && !!transactionHash

  // 未连接 / 非 owner 且不是刚完成转移 → 不渲染
  if (!isConnected || (!isOwner && !justTransferred)) return null

  const handleTransfer = async () => {
    setActionError(null)
    try {
      await transferTo(recipient)
    } catch (err) {
      const code = (err as Error)?.message || ''
      setActionError(ERROR_KEYS[code] ? t(ERROR_KEYS[code]) : t('agentTransfer.errGeneric', { error: code }))
      setConfirming(false)
    }
  }

  const rebindHref = `/user/agent-wallets?chain=${encodeURIComponent(chain)}&agentId=${encodeURIComponent(String(agentId))}`

  return (
    <div className="glass-card p-4 space-y-3" data-testid="agent-transfer-card">
      <div className="flex items-center gap-2">
        <Send className="w-4 h-4 text-accent-cyan" />
        <h3 className="font-semibold text-sm">{t('agentTransfer.title')}</h3>
      </div>

      {isConfirmed && transactionHash ? (
        <div className="space-y-3" data-testid="agent-transfer-success">
          <div className="flex items-center gap-2 text-sm text-green-400">
            <CheckCircle2 className="w-4 h-4" />
            {t('agentTransfer.txDone')}
          </div>
          <p className="text-xs text-text-secondary leading-relaxed">{t('agentTransfer.rebindHint')}</p>
          <Link href={rebindHref} className="btn-secondary text-xs px-3 py-2 flex items-center justify-center gap-1.5">
            {t('agentTransfer.rebindAction')} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <a
            href={getExplorerTxUrl(chain, transactionHash)}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-accent-cyan flex items-center gap-1"
          >
            {t('agentTransfer.viewTx')} <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      ) : (
        <>
          <p className="text-xs text-text-secondary leading-relaxed">{t('agentTransfer.subtitle')}</p>
          <ul className="text-xs text-text-muted space-y-1 list-disc pl-4">
            <li>{t('agentTransfer.warningWallet')}</li>
            <li>{t('agentTransfer.warningReputation')}</li>
            <li>{t('agentTransfer.warningIrreversible')}</li>
          </ul>

          <label className="block text-xs text-text-muted">{t('agentTransfer.recipientLabel')}</label>
          <input
            value={recipient}
            onChange={(e) => { setRecipient(e.target.value); setConfirming(false); setActionError(null) }}
            placeholder={t('agentTransfer.recipientPlaceholder')}
            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm font-mono"
            data-testid="agent-transfer-recipient"
            disabled={isTransferring || isConfirming}
          />

          {confirming ? (
            <div className="rounded-lg border border-yellow-400/30 bg-yellow-400/5 p-3 space-y-2" data-testid="agent-transfer-confirm">
              <div className="flex items-start gap-2 text-xs text-yellow-400">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{t('agentTransfer.confirmHint', { chain: CHAIN_LABEL[chain] || chain, agentId })}</span>
              </div>
              <div className="text-xs text-text-secondary break-all font-mono">{recipient}</div>
              <div className="flex gap-2">
                <button
                  onClick={handleTransfer}
                  disabled={isTransferring || isConfirming}
                  className="btn-primary text-xs px-3 py-2 flex items-center gap-1.5 disabled:opacity-50"
                  data-testid="agent-transfer-confirm-btn"
                >
                  {isTransferring || isConfirming
                    ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> {isConfirming ? t('agentTransfer.txConfirming') : t('agentTransfer.transferring')}</>
                    : t('agentTransfer.confirmAction')}
                </button>
                <button
                  onClick={() => setConfirming(false)}
                  disabled={isTransferring || isConfirming}
                  className="btn-secondary text-xs px-3 py-2 disabled:opacity-50"
                >
                  {t('agentTransfer.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { setConfirming(true); setActionError(null) }}
              disabled={!recipient.trim() || isTransferring || isConfirming}
              className="btn-secondary text-xs px-3 py-2 w-full flex items-center justify-center gap-1.5 disabled:opacity-50"
              data-testid="agent-transfer-start-btn"
            >
              <Send className="w-3.5 h-3.5" /> {t('agentTransfer.action')}
            </button>
          )}

          {actionError && <p className="text-xs text-red-400" data-testid="agent-transfer-error">{actionError}</p>}
        </>
      )}
    </div>
  )
}
