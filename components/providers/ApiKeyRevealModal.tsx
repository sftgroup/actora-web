// ---------------------------------------------------------------------------
// 首次登录一次性展示平台 API Key
// ---------------------------------------------------------------------------
// 网关只在 verify 时返回一次明文 Key（之后仅存哈希），整页刷新后无法恢复。
// 这里在 `isNew && apiKey` 时强制展示，避免 C 端用户错过。
// /start 页已有自己的 Key 卡片，避免重复展示。
// ---------------------------------------------------------------------------

'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Copy, KeyRound } from 'lucide-react'

export function ApiKeyRevealModal({ apiKey, onDismiss }: { apiKey: string; onDismiss: () => void }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  // 用 location 而不是 usePathname：该组件在部分单测里没有 Next router 上下文。
  const onStartPage = typeof window !== 'undefined' && window.location.pathname === '/start'
  if (onStartPage) return null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(apiKey)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* 剪贴板不可用时保持静默，用户仍可手动选中复制 */
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="glass-card w-full max-w-lg p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-accent-cyan" />
          </div>
          <div>
            <h2 className="font-semibold">{t('userSettings.apiKeyIssuedTitle')}</h2>
            <p className="text-xs text-text-muted mt-1">{t('userSettings.apiKeyIssuedDesc')}</p>
          </div>
        </div>

        <code className="block px-3 py-2.5 bg-white/5 border border-white/5 rounded-lg text-sm font-mono break-all select-all">
          {apiKey}
        </code>

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={copy} className="btn-secondary text-sm py-1.5 px-3 inline-flex items-center gap-1.5">
            {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            {copied ? t('userSettings.copied') : t('userSettings.copy')}
          </button>
          <span className="text-[11px] text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('userSettings.keyOnceWarning')}
          </span>
        </div>

        <button onClick={onDismiss} className="btn-primary w-full text-sm py-2.5">
          {t('userSettings.savedKey')}
        </button>
      </div>
    </div>
  )
}
