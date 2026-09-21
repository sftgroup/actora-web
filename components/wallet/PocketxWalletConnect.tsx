// ---------------------------------------------------------------------------
// Actora — PocketX 白标钱包 UI（MPC 邮箱钱包登录）
// ---------------------------------------------------------------------------
// 未连接：下拉入口 + 邮箱验证码登录弹窗（复用 MPC 服务 send-code/register/recover）。
// 已连接：展示 MPC owner EOA 地址 + Kernel 智能账户地址（counterfactual）+ 断开。
// 不接触私钥 —— 会话持久化仅存 email/address，签名委托 MPC 服务。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { Mail, LogOut, Wallet, Loader2, X, Smartphone, ArrowUpRight, Bot, CheckCircle, XCircle, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { PocketxChatModal } from '@/components/wallet/PocketxChatModal'
import { PocketxSessionModal } from '@/components/wallet/PocketxSessionModal'
import { ChainSwitcher } from '@/components/wallet/ChainSwitcher'
import { brandCssVars } from '@/lib/pocketx/brand'
import { shortAddress } from '@/lib/format'
import { formatUnits, isAddress } from 'viem'

/** 已连接徽标（owner + 余额 + 智能账户地址 + 功能入口 + 链切换 + 断开） */
export function PocketxWalletBadge() {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [transferOpen, setTransferOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [sessionOpen, setSessionOpen] = useState(false)

  if (!px.isConnected) return null

  const f = px.features
  const showChat = f.isEnabled('chat')
  const showTransfer = f.isEnabled('transfer')
  const showSessionKey = f.isEnabled('sessionKey')
  const showMultiChain = f.isEnabled('multiChain')

  const balanceText =
    px.balanceWei !== null ? Number(formatUnits(px.balanceWei, 18)).toLocaleString(undefined, { maximumFractionDigits: 4 }) : '—'

  return (
    <div className="flex flex-col items-end gap-1" style={brandCssVars(px.brand)}>
      <div className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg">
        <Smartphone className="w-3.5 h-3.5 text-brand-primary" />
        <span className="text-sm font-medium text-text-primary">{px.brand.name} {shortAddress(px.address!)}</span>
        {showSessionKey && (
          <button
            onClick={() => setSessionOpen(true)}
            className="p-1 text-text-muted hover:text-brand-primary transition-colors rounded-lg hover:bg-brand-primary/10"
            title={t('pocketx.sessionTitle')}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
        )}
        {showChat && (
          <button
            onClick={() => setChatOpen(true)}
            className="p-1 text-text-muted hover:text-brand-primary transition-colors rounded-lg hover:bg-brand-primary/10"
            title={t('pocketx.chatTitle')}
          >
            <Bot className="w-3.5 h-3.5" />
          </button>
        )}
        {showTransfer && (
          <button
            onClick={() => setTransferOpen(true)}
            className="p-1 text-text-muted hover:text-brand-primary transition-colors rounded-lg hover:bg-brand-primary/10"
            title={t('pocketx.send')}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
        <button onClick={px.disconnect} className="p-1 text-text-muted hover:text-red-400 transition-colors rounded-lg hover:bg-red-500/10" title={t('common.disconnect')}>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
      {showMultiChain && (
        <div className="flex items-center gap-1">
          <ChainSwitcher compact />
        </div>
      )}
      {px.smartAccount && (
        <>
          <span className="text-[10px] text-text-muted flex items-center gap-1">
            {t('pocketx.balance')}: <span className="text-brand-primary">{balanceText} {px.chainAlias === 'oxachain' ? 'OXA' : px.chains.find(c => c.id === px.chainAlias)?.label}</span>
            {px.isBalanceLoading && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
          </span>
          <span className="text-[10px] text-text-muted" title={px.smartAccount}>
            {t('pocketx.smartAccount')}: {shortAddress(px.smartAccount)}
          </span>
        </>
      )}
      {transferOpen && <PocketxTransferModal onClose={() => setTransferOpen(false)} />}
      {chatOpen && <PocketxChatModal onClose={() => setChatOpen(false)} />}
      {sessionOpen && <PocketxSessionModal onClose={() => setSessionOpen(false)} />}
    </div>
  )
}

/** 未连接入口（默认放入钱包选择下拉；variant="primary" 作为顶部栏直接登录按钮） */
export function PocketxWalletConnect({ variant = 'dropdown' }: { variant?: 'dropdown' | 'primary' }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  if (variant === 'primary') {
    return (
      <span style={brandCssVars(px.brand)} className="contents">
        <button
          onClick={() => setOpen(true)}
          disabled={px.isLoading}
          className="btn-primary text-sm py-2 px-4 flex items-center gap-2"
        >
          <Mail className="w-4 h-4" />
          <span>{t('pocketx.login')}</span>
          {px.isLoading && <div className="w-1.5 h-1.5 bg-brand-primary rounded-full animate-pulse" />}
        </button>
        {open && <PocketxLoginModal onClose={() => setOpen(false)} />}
      </span>
    )
  }

  return (
    <span style={brandCssVars(px.brand)} className="contents">
      <button
        onClick={() => setOpen(true)}
        disabled={px.isLoading}
        className="flex items-center justify-between w-full px-3 py-2.5 text-left hover:bg-white/5 rounded-lg transition-colors disabled:opacity-50"
      >
        <div className="flex items-center gap-3">
          <div className="w-6 h-6 bg-white/5 rounded flex items-center justify-center">
            <Mail className="w-3 h-3 text-text-muted" />
          </div>
          <span className="text-sm font-medium text-text-primary">{t('pocketx.login')}</span>
        </div>
        {px.isLoading && <div className="w-1.5 h-1.5 bg-brand-primary rounded-full animate-pulse" />}
      </button>
      {open && <PocketxLoginModal onClose={() => setOpen(false)} />}
    </span>
  )
}

/** 邮箱 + 验证码登录弹窗 */
function PocketxLoginModal({ onClose }: { onClose: () => void }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [sending, setSending] = useState(false)

  const handleSendCode = async () => {
    if (!email.trim()) return
    setSending(true)
    try {
      await px.sendCode(email.trim())
      setCodeSent(true)
    } catch {
      // px.error 已由 Provider 记录
    } finally {
      setSending(false)
    }
  }

  const handleConnect = async () => {
    if (!email.trim() || !code.trim()) return
    try {
      await px.connect(email.trim(), code.trim())
      onClose()
    } catch {
      // px.error 已由 Provider 记录
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-sm glass-card p-6 rounded-2xl">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-primary to-brand-primary/60 flex items-center justify-center">
            <Wallet className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-semibold text-text-primary">{t('pocketx.title')}</h3>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('pocketx.email')}</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50"
            />
          </div>

          <button
            onClick={handleSendCode}
            disabled={sending || !email.trim()}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {codeSent ? t('pocketx.resendCode') : t('pocketx.sendCode')}
          </button>

          {codeSent && (
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('pocketx.code')}</label>
              <input
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="6-digit"
                inputMode="numeric"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50"
              />
            </div>
          )}

          {px.error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{px.error}</div>
          )}

          {codeSent && (
            <button
              onClick={handleConnect}
              disabled={px.isLoading || !code.trim()}
              className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
            >
              {px.isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('pocketx.connect')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** 智能账户转账弹窗（A-4 + B-3 交易确认 UI：pending/success/失败 步骤指示器） */
function PocketxTransferModal({ onClose }: { onClose: () => void }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [sending, setSending] = useState(false)
  const [stage, setStage] = useState<'sign' | 'broadcast' | 'confirmed' | null>(null)
  const [finalStatus, setFinalStatus] = useState<'success' | 'failed' | null>(null)
  const [result, setResult] = useState<{ txHash?: string; userOpHash: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const amountWei = amount ? BigInt(Math.round(parseFloat(amount) * 1e18)) : BigInt(0)
  const insufficient =
    px.balanceWei !== null && amountWei > px.balanceWei

  const handleSend = async () => {
    if (!isAddress(to) || !amount || amountWei <= BigInt(0) || insufficient) return
    setSending(true)
    setError(null)
    setResult(null)
    setFinalStatus(null)
    setStage('sign')
    try {
      const r = await px.transfer({
        to: to as `0x${string}`,
        valueWei: amountWei,
        onStage: s => setStage(s),
      })
      setResult({ txHash: r.txHash, userOpHash: r.userOpHash })
      setFinalStatus(r.receiptStatus === 'success' ? 'success' : r.txHash ? 'success' : 'failed')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setFinalStatus('failed')
    } finally {
      setSending(false)
    }
  }

  // B-3 步骤指示器：MPC 签名 → 广播 → 确认上链
  const steps: { key: string; label: string }[] = [
    { key: 'sign', label: t('pocketx.stepSign') },
    { key: 'broadcast', label: t('pocketx.stepBroadcast') },
    { key: 'confirmed', label: t('pocketx.stepConfirmed') },
  ]
  const activeIdx = stage ? steps.findIndex(s => s.key === stage) : -1

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-sm glass-card p-6 rounded-2xl">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-primary to-brand-primary/60 flex items-center justify-center">
            <ArrowUpRight className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-semibold text-text-primary">{t('pocketx.sendTitle')}</h3>
          <span className="ml-auto text-[10px] text-text-muted">{px.chains.find(c => c.id === px.chainAlias)?.label}</span>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('pocketx.recipient')}</label>
            <input
              type="text"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="0x..."
              disabled={sending}
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50 font-mono disabled:opacity-50"
            />
          </div>
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('pocketx.amount')}</label>
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0.0"
              disabled={sending}
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50 disabled:opacity-50"
            />
          </div>

          {insufficient && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{t('pocketx.insufficientBalance')}</div>
          )}
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 break-words">{error}</div>
          )}

          {/* B-3 交易确认步骤指示器 */}
          {sending && (
            <div className="space-y-2 p-3 bg-brand-primary/10 border border-brand-primary/20 rounded-lg">
              {steps.map((s, i) => {
                const done = activeIdx > i || finalStatus === 'success'
                const active = i === activeIdx && finalStatus === null
                return (
                  <div key={s.key} className="flex items-center gap-2 text-xs">
                    {done ? (
                      <CheckCircle className="w-3.5 h-3.5 text-green-400 shrink-0" />
                    ) : active ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-primary shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0" />
                    )}
                    <span className={done ? 'text-green-400' : active ? 'text-brand-primary' : 'text-text-muted'}>{s.label}</span>
                  </div>
                )
              })}
            </div>
          )}

          {finalStatus === 'success' && result?.txHash && (
            <div className="flex items-center gap-2 p-2 bg-green-500/10 border border-green-500/20 rounded-lg text-xs text-green-400 break-all">
              <CheckCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t('pocketx.txSuccess')}: {shortAddress(result.txHash)}
              </span>
            </div>
          )}
          {finalStatus === 'failed' && (
            <div className="flex items-center gap-2 p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 break-all">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t('pocketx.txFailed')}
                {result?.userOpHash ? ` (userOpHash: ${shortAddress(result.userOpHash)})` : ''}
              </span>
            </div>
          )}
          {finalStatus === 'success' && result && !result.txHash && (
            <div className="flex items-center gap-2 p-2 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-xs text-yellow-400 break-all">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{t('pocketx.txFailed')} (userOpHash: {shortAddress(result.userOpHash)})</span>
            </div>
          )}

          <button
            onClick={handleSend}
            disabled={sending || !isAddress(to) || !amount || amountWei <= BigInt(0) || insufficient}
            className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {sending ? t('pocketx.txPending') : t('pocketx.send')}
          </button>
        </div>
      </div>
    </div>
  )
}
