// ---------------------------------------------------------------------------
// Actora — 钱包内 SessionKey 授权弹窗（B-1 免确认自动执行）
// ---------------------------------------------------------------------------
// 授权表单：单笔限额 + 日限额 + 有效期 + 授权目标（缺省任意地址）。
// 授权流程：生成 session key → owner MPC 对 ENABLE digest 签名（限额/有效期
// 写入链上 Session 模块）→ bundler 广播。授权成功后展示 sessionId + session
// key 私钥（可复制，部署到 Engine/gateway 驱动「免确认自动执行」）。
// 已授权会话列表：可复制私钥 / 撤销（owner MPC 签名 disable op）。
// ---------------------------------------------------------------------------

'use client'

import { useMemo, useState } from 'react'
import { KeyRound, Loader2, X, CheckCircle, XCircle, Copy, Trash2, Eye, EyeOff, AlertCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { formatUnits, isAddress } from 'viem'

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`
const shortId = (id: string) => `${id.slice(0, 10)}...${id.slice(-6)}`

export function PocketxSessionModal({ onClose }: { onClose: () => void }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()

  // 授权表单
  const [valueLimit, setValueLimit] = useState('') // 单笔限额（OXA）
  const [dailyLimit, setDailyLimit] = useState('') // 日限额（OXA）
  const [validDays, setValidDays] = useState('30')
  const [target, setTarget] = useState('') // 授权目标（空 = 任意地址）
  const [working, setWorking] = useState(false)
  const [stage, setStage] = useState<'sign' | 'broadcast' | 'confirmed' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastResult, setLastResult] = useState<{ sessionId: string; signer: string; privateKey: string } | null>(null)
  const [showSecret, setShowSecret] = useState(false)

  // 撤销状态（按 sessionId 跟踪）
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const handleEnable = async () => {
    if (working) return
    setWorking(true)
    setError(null)
    setLastResult(null)
    try {
      const result = await px.enableSession({
        valueLimitWei: valueLimit ? BigInt(Math.round(parseFloat(valueLimit) * 1e18)) : BigInt(0),
        dailyLimitWei: dailyLimit ? BigInt(Math.round(parseFloat(dailyLimit) * 1e18)) : BigInt(0),
        validUntil: Math.floor(Date.now() / 1000) + Number(validDays || '0') * 24 * 3600,
        target: target && isAddress(target) ? (target as `0x${string}`) : undefined,
        onStage: s => setStage(s),
      })
      setLastResult({ sessionId: result.sessionId, signer: result.signer, privateKey: result.privateKey })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
      setStage(null)
    }
  }

  const handleRevoke = async (sessionId: string) => {
    if (revokingId) return
    setRevokingId(sessionId)
    setError(null)
    try {
      await px.disableSession(sessionId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setRevokingId(null)
    }
  }

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied(null), 1500)
    } catch { /* clipboard unavailable */ }
  }

  const activeSessions = useMemo(() => px.sessions.filter(s => s.status === 'enabled'), [px.sessions])

  const steps: { key: string; label: string }[] = [
    { key: 'sign', label: t('pocketx.stepSign') },
    { key: 'broadcast', label: t('pocketx.stepBroadcast') },
    { key: 'confirmed', label: t('pocketx.stepConfirmed') },
  ]
  const activeIdx = stage ? steps.findIndex(s => s.key === stage) : -1

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-lg glass-card p-6 rounded-2xl max-h-[85vh] overflow-y-auto">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-primary to-brand-primary/60 flex items-center justify-center">
            <KeyRound className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-semibold text-text-primary">{t('pocketx.sessionTitle')}</h3>
          <span className="ml-auto text-[10px] text-text-muted">{px.chains.find(c => c.id === px.chainAlias)?.label}</span>
        </div>

        {/* 授权表单 */}
        <div className="space-y-3 p-4 bg-white/5 border border-white/10 rounded-xl">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('pocketx.sessionValueLimit')}</label>
              <input
                type="number" min="0" step="any"
                value={valueLimit}
                onChange={e => setValueLimit(e.target.value)}
                placeholder="0.1"
                disabled={working}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('pocketx.sessionDailyLimit')}</label>
              <input
                type="number" min="0" step="any"
                value={dailyLimit}
                onChange={e => setDailyLimit(e.target.value)}
                placeholder="1.0"
                disabled={working}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50 disabled:opacity-50"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('pocketx.sessionValidDays')}</label>
              <select
                value={validDays}
                onChange={e => setValidDays(e.target.value)}
                disabled={working}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-brand-primary/50 disabled:opacity-50"
              >
                <option value="1">1</option>
                <option value="7">7</option>
                <option value="30">30</option>
                <option value="90">90</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-text-muted mb-1 block">{t('pocketx.sessionTarget')}</label>
              <input
                type="text"
                value={target}
                onChange={e => setTarget(e.target.value)}
                placeholder={t('pocketx.sessionTargetAny')}
                disabled={working}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50 font-mono disabled:opacity-50"
              />
            </div>
          </div>
          <p className="text-[11px] text-text-muted leading-relaxed">{t('pocketx.sessionHint')}</p>

          {error && (
            <div className="flex items-start gap-2 p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 break-words">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* 授权步骤指示器 */}
          {working && (
            <div className="space-y-2 p-3 bg-brand-primary/10 border border-brand-primary/20 rounded-lg">
              {steps.map((s, i) => {
                const done = activeIdx > i
                const active = i === activeIdx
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

          {lastResult && (
            <div className="space-y-2 p-3 bg-green-500/10 border border-green-500/20 rounded-lg text-xs">
              <div className="flex items-center gap-2 text-green-400 font-medium">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                {t('pocketx.sessionEnabled')}
              </div>
              <div className="flex items-center gap-2 text-text-secondary">
                <span className="text-text-muted">{t('pocketx.sessionIdLabel')}</span>
                <span className="font-mono">{shortId(lastResult.sessionId)}</span>
                <button onClick={() => copy(lastResult.sessionId, `id-${lastResult.sessionId}`)} className="text-text-muted hover:text-brand-primary">
                  {copied === `id-${lastResult.sessionId}` ? <CheckCircle className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="flex items-center gap-2 text-text-secondary">
                <span className="text-text-muted">Signer:</span>
                <span className="font-mono">{short(lastResult.signer)}</span>
              </div>
              <div className="rounded-lg bg-black/20 border border-white/10 p-2">
                <div className="flex items-center gap-2 text-text-muted mb-1">
                  <span>{t('pocketx.sessionSecretKey')}</span>
                  <button onClick={() => setShowSecret(v => !v)} className="text-text-muted hover:text-brand-primary">
                    {showSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button onClick={() => copy(lastResult.privateKey, 'sk')} className="text-text-muted hover:text-brand-primary">
                    {copied === 'sk' ? <CheckCircle className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                <code className="font-mono break-all text-[11px]">{showSecret ? lastResult.privateKey : '•'.repeat(24)}</code>
              </div>
              <p className="text-[11px] text-text-muted">{t('pocketx.sessionSecretHint')}</p>
            </div>
          )}

          <button
            onClick={handleEnable}
            disabled={working}
            className="w-full btn-primary text-sm py-2 flex items-center justify-center gap-2"
          >
            {working && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {t('pocketx.sessionEnable')}
          </button>
        </div>

        {/* 已授权会话列表 */}
        <div className="mt-4">
          <h4 className="text-xs font-medium text-text-muted mb-2">{t('pocketx.sessionList')} ({activeSessions.length})</h4>
          {activeSessions.length === 0 && (
            <div className="text-center py-6 bg-white/5 border border-white/5 rounded-lg text-xs text-text-muted">
              {t('pocketx.sessionEmpty')}
            </div>
          )}
          <div className="space-y-2">
            {activeSessions.map(s => {
              const expired = s.validUntil * 1000 < Date.now()
              return (
                <div key={s.sessionId} className={`p-3 bg-white/5 border rounded-lg text-xs ${expired ? 'border-white/5 opacity-60' : 'border-white/10'}`}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-mono text-text-primary">{shortId(s.sessionId)}</span>
                    <span className="flex items-center gap-1">
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${expired ? 'bg-yellow-500/10 text-yellow-400' : 'bg-green-500/10 text-green-400'}`}>
                        {expired ? t('pocketx.sessionExpired') : t('pocketx.sessionActive')}
                      </span>
                      <button
                        onClick={() => copy(s.privateKey, `sk-${s.sessionId}`)}
                        title={t('pocketx.sessionCopySecret')}
                        className="p-1 text-text-muted hover:text-brand-primary rounded"
                      >
                        {copied === `sk-${s.sessionId}` ? <CheckCircle className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                      <button
                        onClick={() => handleRevoke(s.sessionId)}
                        disabled={revokingId === s.sessionId}
                        title={t('pocketx.sessionRevoke')}
                        className="p-1 text-text-muted hover:text-red-400 rounded disabled:opacity-40"
                      >
                        {revokingId === s.sessionId ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      </button>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-text-muted">
                    <span>{t('pocketx.signerLabel')} <span className="font-mono text-text-secondary">{short(s.signer)}</span></span>
                    <span>{t('pocketx.sessionValueLimit')}: {formatUnits(BigInt(s.valueLimitWei), 18)}</span>
                    <span>{t('pocketx.sessionDailyLimit')}: {formatUnits(BigInt(s.dailyLimitWei), 18)}</span>
                    <span>~{new Date(s.validUntil * 1000).toLocaleDateString()}</span>
                    {s.target !== '0x0000000000000000000000000000000000000000' && (
                      <span>{t('pocketx.sessionTarget')}: <span className="font-mono">{short(s.target)}</span></span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
