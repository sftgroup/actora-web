// ---------------------------------------------------------------------------
// AgentX — PocketX 白标钱包 UI（MPC 邮箱钱包登录）
// ---------------------------------------------------------------------------
// 未连接：下拉入口 + 邮箱验证码登录弹窗（复用 MPC 服务 send-code/register/recover）。
// 已连接：展示 MPC owner EOA 地址 + Kernel 智能账户地址（counterfactual）+ 断开。
// 不接触私钥 —— 会话持久化仅存 email/address，签名委托 MPC 服务。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { Mail, LogOut, Wallet, Loader2, X, Smartphone, ArrowUpRight, Bot, CheckCircle, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { PocketxChatModal } from '@/components/wallet/PocketxChatModal'
import { formatUnits, isAddress } from 'viem'

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`

/** 已连接徽标（owner + 余额 + 智能账户地址 + 对话 + 转账 + 断开） */
export function PocketxWalletBadge() {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [transferOpen, setTransferOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)

  if (!px.isConnected) return null

  const balanceText =
    px.balanceWei !== null ? Number(formatUnits(px.balanceWei, 18)).toLocaleString(undefined, { maximumFractionDigits: 4 }) : '—'

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg">
        <Smartphone className="w-3.5 h-3.5 text-accent-purple" />
        <span className="text-sm font-medium text-text-primary">{short(px.address!)}</span>
        <button
          onClick={() => setChatOpen(true)}
          className="p-1 text-text-muted hover:text-accent-purple transition-colors rounded-lg hover:bg-accent-purple/10"
          title={t('pocketx.chatTitle')}
        >
          <Bot className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setTransferOpen(true)}
          className="p-1 text-text-muted hover:text-accent-purple transition-colors rounded-lg hover:bg-accent-purple/10"
          title={t('pocketx.send')}
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
        <button onClick={px.disconnect} className="p-1 text-text-muted hover:text-red-400 transition-colors rounded-lg hover:bg-red-500/10" title={t('common.disconnect')}>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
      {px.smartAccount && (
        <>
          <span className="text-[10px] text-text-muted flex items-center gap-1">
            {t('pocketx.balance')}: <span className="text-accent-purple">{balanceText} OXA</span>
            {px.isBalanceLoading && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
          </span>
          <span className="text-[10px] text-text-muted" title={px.smartAccount}>
            {t('pocketx.smartAccount')}: {short(px.smartAccount)}
          </span>
        </>
      )}
      {transferOpen && <PocketxTransferModal onClose={() => setTransferOpen(false)} />}
      {chatOpen && <PocketxChatModal onClose={() => setChatOpen(false)} />}
    </div>
  )
}

/** 未连接入口（放入钱包选择下拉，作为最后一个选项） */
export function PocketxWalletConnect() {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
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
        {px.isLoading && <div className="w-1.5 h-1.5 bg-accent-purple rounded-full animate-pulse" />}
      </button>
      {open && <PocketxLoginModal onClose={() => setOpen(false)} />}
    </>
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
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center">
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
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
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
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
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

/** 智能账户转账弹窗（A-4：Native OXA） */
function PocketxTransferModal({ onClose }: { onClose: () => void }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [sending, setSending] = useState(false)
  const [stage, setStage] = useState<string | null>(null)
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
    try {
      const r = await px.transfer({
        to: to as `0x${string}`,
        valueWei: amountWei,
        onStage: s => setStage(s),
      })
      if (r.receiptStatus === 'success') {
        setResult({ txHash: r.txHash, userOpHash: r.userOpHash })
      } else if (r.txHash) {
        setResult({ txHash: r.txHash, userOpHash: r.userOpHash })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
      setStage(null)
    }
  }

  const statusLabel =
    stage === 'sign' || stage === 'broadcast'
      ? t('pocketx.txBroadcast')
      : stage === 'confirmed'
        ? t('pocketx.txSuccess')
        : null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-sm glass-card p-6 rounded-2xl">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-purple to-accent-cyan flex items-center justify-center">
            <ArrowUpRight className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-semibold text-text-primary">{t('pocketx.sendTitle')}</h3>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('pocketx.recipient')}</label>
            <input
              type="text"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="0x..."
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50 font-mono"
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
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
            />
          </div>

          {insufficient && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{t('pocketx.insufficientBalance')}</div>
          )}
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 break-words">{error}</div>
          )}
          {statusLabel && (
            <div className="flex items-center gap-2 p-2 bg-accent-purple/10 border border-accent-purple/20 rounded-lg text-xs text-accent-purple">
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
              {statusLabel}
            </div>
          )}
          {result?.txHash && (
            <div className="flex items-center gap-2 p-2 bg-green-500/10 border border-green-500/20 rounded-lg text-xs text-green-400 break-all">
              <CheckCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t('pocketx.txSuccess')}: {short(result.txHash)}
              </span>
            </div>
          )}
          {result && !result.txHash && (
            <div className="flex items-center gap-2 p-2 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-xs text-yellow-400 break-all">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{t('pocketx.txFailed')} (userOpHash: {short(result.userOpHash)})</span>
            </div>
          )}

          <button
            onClick={handleSend}
            disabled={sending || !isAddress(to) || !amount || amountWei <= BigInt(0) || insufficient}
            className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {t('pocketx.send')}
          </button>
        </div>
      </div>
    </div>
  )
}
