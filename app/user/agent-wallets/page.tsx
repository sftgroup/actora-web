// app/user/agent-wallets/page.tsx — Agent wallet (EIP-712) rebind
// ---------------------------------------------------------------------------
// P1.9：迁移 / 新建后把 canonical IdentityRegistry 的 `agentWallet` 绑到 owner。
// 未完成重绑的 agent 不允许上架（P2.3 在同一口径上做门控）。
// ---------------------------------------------------------------------------
'use client'

import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAccount } from 'wagmi'
import { isAddress } from 'viem'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Link2, Loader2, RefreshCw, Wallet } from 'lucide-react'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAgentWalletRebind } from '@/hooks/useAgentWalletRebind'
import {
  CHAINS as CHAIN_META,
  DEFAULT_CHAIN_KEY,
  PUBLIC_CHAINS,
  getExplorerTxUrl,
  parseChainParam,
  type SubscriptionChainKey,
} from '@/lib/chains'
import { InvalidChainNotice } from '@/components/chain/InvalidChainNotice'

/** hook / 合约错误码 → i18n key（未知错误按通用失败展示）。 */
const ERROR_KEYS: Record<string, string> = {
  invalidAgentId: 'agentWallet.errInvalidAgentId',
  agentNotFound: 'agentWallet.errAgentNotFound',
  notOwner: 'agentWallet.errNotOwner',
  mustSignWithNewWallet: 'agentWallet.errMustSignWithNewWallet',
  walletNotConnected: 'agentWallet.errWalletNotConnected',
}

export default function AgentWalletsPage() {
  const { address, isConnected } = useAccount()
  const searchParams = useSearchParams()

  // 支持从 Agent 转移卡片跳转时预填（?chain=bsc&agentId=12）：
  // 转移会清空 agentWallet，新 owner 需立即重绑才能上架/收款。
  const rawChain = searchParams.get('chain')
  // 缺失 chain → 页内默认 BSC（可用链选择器切换）；非法 → 终止态，不发起任何读请求（I3）。
  const parsedChain = parseChainParam(rawChain)
  const presetAgentId = (searchParams.get('agentId') || '').trim()

  if (rawChain && !parsedChain) {
    return (
      <AppLayout>
        <InvalidChainNotice raw={rawChain} basePath="/user/agent-wallets" />
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <AgentWalletsContent
        initialChain={parsedChain ?? DEFAULT_CHAIN_KEY}
        presetAgentId={presetAgentId}
        address={address}
        isConnected={isConnected}
      />
    </AppLayout>
  )
}

function AgentWalletsContent({
  initialChain,
  presetAgentId,
  address,
  isConnected,
}: {
  initialChain: SubscriptionChainKey
  presetAgentId: string
  address?: `0x${string}`
  isConnected: boolean
}) {
  const { t } = useTranslation()
  const hasPreset = /^\d+$/.test(presetAgentId)

  const [chain, setChain] = useState<SubscriptionChainKey>(initialChain)
  const [agentIdInput, setAgentIdInput] = useState(hasPreset ? presetAgentId : '')
  const [committedId, setCommittedId] = useState(hasPreset ? presetAgentId : '')
  const [customWallet, setCustomWallet] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const {
    owner,
    agentWallet,
    needsRebind,
    isLoading,
    isBinding,
    error,
    transactionHash,
    isConfirming,
    isConfirmed,
    refetch,
    bindToOwner,
    bindTo,
  } = useAgentWalletRebind(committedId, chain)

  const isOwner = useMemo(
    () => !!owner && !!address && owner.toLowerCase() === address.toLowerCase(),
    [owner, address],
  )

  const rawError = actionError ?? error
  const errorKey = rawError ? ERROR_KEYS[rawError] ?? 'agentWallet.errGeneric' : null

  const run = async (fn: () => Promise<unknown>) => {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      // 写路径的错误码来自 hook 抛出的 Error.message（invalidAgentId / notOwner / ...）
      setActionError(err instanceof Error ? err.message : 'rebindFailed')
    }
  }

  const handleBindOwner = () => run(bindToOwner)

  const handleBindCustom = () => {
    const target = customWallet.trim()
    if (!isAddress(target)) return
    return run(() => bindTo(target))
  }

  return (
    <div className="max-w-3xl mx-auto py-8 px-6 space-y-6">
        <div>
          <h1 className="heading-md">{t('agentWallet.title')}</h1>
          <p className="body text-text-secondary mt-1">{t('agentWallet.subtitle')}</p>
        </div>

        {!isConnected ? (
          <div className="glass-card p-10 text-center">
            <AlertCircle className="w-14 h-14 text-accent-purple/40 mx-auto mb-4" />
            <p className="body text-text-muted">{t('agentWallet.errWalletNotConnected')}</p>
          </div>
        ) : (
          <>
            <div className="glass-card p-6 space-y-4">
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
                    {CHAIN_META[c].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  value={agentIdInput}
                  onChange={(e) => setAgentIdInput(e.target.value)}
                  inputMode="numeric"
                  placeholder={t('agentWallet.agentIdPlaceholder')}
                  className="input flex-1"
                />
                <button
                  onClick={() => {
                    setActionError(null)
                    setCommittedId(agentIdInput.trim())
                  }}
                  disabled={isLoading || !agentIdInput.trim()}
                  className="btn-primary text-sm py-2"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {t('agentWallet.check')}
                </button>
              </div>

              <p className="text-xs text-text-muted">
                {t('agentWallet.connectedAs', { address: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : '' })}
              </p>
            </div>

            {errorKey && (
              <div className="rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-400">
                {errorKey === 'agentWallet.errGeneric'
                  ? t(errorKey, { error })
                  : t(errorKey)}
              </div>
            )}

            {owner && (
              <div className="glass-card p-6 space-y-4">
                <div className="flex items-start gap-3">
                  {needsRebind ? (
                    <AlertCircle className="w-5 h-5 text-yellow-400 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-green-400 mt-0.5" />
                  )}
                  <div className="flex-1 space-y-1">
                    <div className="font-medium">
                      {needsRebind ? t('agentWallet.statusUnbound') : t('agentWallet.statusBound')}
                    </div>
                    <div className="text-xs text-text-muted break-all">
                      {t('agentWallet.owner')}: {owner}
                    </div>
                    <div className="text-xs text-text-muted break-all">
                      {t('agentWallet.currentWallet')}: {agentWallet ?? t('agentWallet.unset')}
                    </div>
                  </div>
                </div>

                {needsRebind && (
                  <div className="space-y-3 pt-2 border-t border-white/5">
                    {isOwner ? (
                      <>
                        <button
                          onClick={handleBindOwner}
                          disabled={isBinding || isConfirming}
                          className="btn-primary text-sm py-2 w-full sm:w-auto"
                        >
                          {isBinding || isConfirming
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <Link2 className="w-4 h-4" />}
                          {isBinding ? t('agentWallet.binding') : t('agentWallet.bindToOwner')}
                        </button>

                        <div className="space-y-2">
                          <label className="text-xs text-text-muted">{t('agentWallet.customAddress')}</label>
                          <div className="flex gap-2">
                            <input
                              value={customWallet}
                              onChange={(e) => setCustomWallet(e.target.value)}
                              placeholder={t('agentWallet.customPlaceholder')}
                              className="input flex-1 font-mono text-xs"
                            />
                            <button
                              onClick={handleBindCustom}
                              disabled={isBinding || isConfirming || !isAddress(customWallet.trim())}
                              className="btn-secondary text-sm py-2"
                            >
                              <Wallet className="w-4 h-4" />
                              {t('agentWallet.bindCustom')}
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-text-muted">{t('agentWallet.errNotOwner')}</p>
                    )}

                    <p className="text-xs text-text-muted">{t('agentWallet.requirements')}</p>
                  </div>
                )}

                {isConfirming && <p className="text-xs text-text-muted">{t('agentWallet.txConfirming')}</p>}
                {isConfirmed && (
                  <p className="text-xs text-green-400 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    {t('agentWallet.txDone')}
                    <button onClick={() => run(refetch)} className="underline">
                      {t('agentWallet.check')}
                    </button>
                  </p>
                )}
                {transactionHash && (
                  <a
                    href={getExplorerTxUrl(chain, transactionHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-accent-cyan hover:underline break-all"
                  >
                    {t('agentWallet.viewTx')}: {transactionHash}
                  </a>
                )}
              </div>
            )}
          </>
        )}
    </div>
  )
}
