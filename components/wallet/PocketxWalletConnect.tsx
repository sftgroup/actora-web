// ---------------------------------------------------------------------------
// AgentX — PocketX 白标钱包 UI（MPC 邮箱钱包登录）
// ---------------------------------------------------------------------------
// 未连接：下拉入口 + 邮箱验证码登录弹窗（复用 MPC 服务 send-code/register/recover）。
// 已连接：展示 MPC owner EOA 地址 + Kernel 智能账户地址（counterfactual）+ 断开。
// 不接触私钥 —— 会话持久化仅存 email/address，签名委托 MPC 服务。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { Mail, LogOut, Wallet, Loader2, X, Smartphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`

/** 已连接徽标（owner + 智能账户地址 + 断开） */
export function PocketxWalletBadge() {
  const px = usePocketxWallet()
  const { t } = useTranslation()

  if (!px.isConnected) return null

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg">
        <Smartphone className="w-3.5 h-3.5 text-accent-purple" />
        <span className="text-sm font-medium text-text-primary">{short(px.address!)}</span>
        <button onClick={px.disconnect} className="p-1 text-text-muted hover:text-red-400 transition-colors rounded-lg hover:bg-red-500/10" title={t('common.disconnect')}>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
      {px.smartAccount && (
        <span className="text-[10px] text-text-muted" title={px.smartAccount}>
          {t('pocketx.smartAccount')}: {short(px.smartAccount)}
        </span>
      )}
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
