'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound, X, Loader2 } from 'lucide-react'

/** 解锁付款会话弹窗（邮箱验证码）。 */
export default function UnlockModal({ agentName, onClose, onUnlock }: { agentName: string; onClose: () => void; onUnlock: (code: string) => Promise<void> }) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleUnlock = async () => {
    if (!code.trim()) return
    setSending(true)
    setError(null)
    try {
      await onUnlock(code.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('unlockModal.unlockFailed'))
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
          <div className="w-8 h-8 rounded-lg bg-accent-cyan/10 flex items-center justify-center">
            <KeyRound className="w-4 h-4 text-accent-cyan" />
          </div>
          <h3 className="font-semibold">{t('unlockModal.title')}</h3>
        </div>
        <p className="text-xs text-text-muted mb-4">
          {t('unlockModal.desc', { agent: agentName })}
        </p>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('unlockModal.code')}</label>
            <input
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder={t('unlockModal.codePlaceholder')}
              inputMode="numeric"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-cyan/50"
            />
          </div>
          {error && (
            <div className="p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">{error}</div>
          )}
          <button
            onClick={handleUnlock}
            disabled={sending || !code.trim()}
            className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
          >
            {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {t('unlockModal.unlock')}
          </button>
        </div>
      </div>
    </div>
  )
}
