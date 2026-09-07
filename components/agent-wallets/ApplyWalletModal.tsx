'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Wallet, X, Loader2 } from 'lucide-react'
import { sendMpcCode, registerOrRecoverMpcWallet } from '@/lib/pocketx/mpc'

/** 申请 MPC 钱包弹窗（邮箱 + 验证码，复用 MPC 服务 register/recover）。
 *  申请成功后把 code 一并回传，供「绑定即解锁」复用（验证码在有效期内可多次验证）。 */
export default function ApplyWalletModal({ onClose, onApplied }: {
  onClose: () => void
  onApplied: (email: string, address: string, code: string) => void
}) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSendCode = async () => {
    if (!email.trim()) return
    setSending(true)
    setError(null)
    try {
      await sendMpcCode(email.trim())
      setCodeSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('applyWalletModal.sendCodeFailed'))
    } finally {
      setSending(false)
    }
  }

  const handleApply = async () => {
    if (!email.trim() || !code.trim()) return
    setSending(true)
    setError(null)
    try {
      const { address } = await registerOrRecoverMpcWallet(email.trim(), code.trim())
      onApplied(email.trim(), address, code.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('applyWalletModal.applyFailed'))
    } finally {
      setSending(false)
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
          <div className="w-8 h-8 rounded-lg bg-accent-purple/10 flex items-center justify-center">
            <Wallet className="w-4 h-4 text-accent-purple" />
          </div>
          <h3 className="font-semibold">{t('applyWalletModal.title')}</h3>
        </div>
        <p className="text-xs text-text-muted mb-4">
          {t('applyWalletModal.desc')}
        </p>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('applyWalletModal.email')}</label>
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
            {codeSent ? t('applyWalletModal.resendCode') : t('applyWalletModal.sendCode')}
          </button>
          {codeSent && (
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('applyWalletModal.code')}</label>
              <input
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder={t('applyWalletModal.codePlaceholder')}
                inputMode="numeric"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-purple/50"
              />
            </div>
          )}
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{error}</div>
          )}
          {codeSent && (
            <button
              onClick={handleApply}
              disabled={sending || !code.trim()}
              className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
            >
              {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('applyWalletModal.confirm')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
