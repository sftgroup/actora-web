// ---------------------------------------------------------------------------
// Actora — 钱包内对话弹窗（A-5 钱包内自然语言对话入口）
// ---------------------------------------------------------------------------
// 钱包内与 Actora Agent 自然语言对话：MPC 邮箱钱包登录后，经 useGatewayAuth
// （MPC 签名器 EIP-191 → Gateway JWT）鉴权，复用 useAgentChat 完成
// SSE 流式对话（text / tool_call / tool_result / thinking / clarification /
// onchain_approval_required）。消息渲染复用 MessageBubble。
// ---------------------------------------------------------------------------

'use client'

import { useEffect, useMemo, useState } from 'react'
import { Bot, ChevronDown, Loader2, Send, Square, X, AlertCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { useAgentChat, type ChatMessage, type OnChainApprovalPayload } from '@/hooks/useAgentChat'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { MessageBubble } from '@/components/chat/MessageBubble'
import { OnchainApprovalModal } from '@/components/a2a/OnchainApprovalModal'
import { GATEWAY_URL_OPTIONAL as gatewayUrl } from '@/lib/gateway'

export function PocketxChatModal({ onClose }: { onClose: () => void }) {
  const px = usePocketxWallet()
  const { t } = useTranslation()
  const [agentId, setAgentId] = useState<number | null>(null)
  const [input, setInput] = useState('')
  const [selectorOpen, setSelectorOpen] = useState(false)
  const [clarification, setClarification] = useState<string | null>(null)
  const [clarificationAnswer, setClarificationAnswer] = useState('')
  const [onchainApproval, setOnchainApproval] = useState<OnChainApprovalPayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { agents, isLoading: agentsLoading } = useAgentRegistry(100)

  // MPC 签名器 → Gateway JWT（externalSigner 优先级，MPC 登录后自动鉴权）
  const auth = useGatewayAuth(gatewayUrl, undefined, px.signer ?? undefined)

  const {
    messages,
    thinkingText,
    isStreaming,
    sendMessage,
    stopStreaming,
    clearMessages,
    setMessages,
    initSession,
  } = useAgentChat()

  // 对话历史持久化（按 agent + 智能账户隔离）
  const sessionKey = useMemo(() => {
    if (!agentId) return undefined
    const who = px.smartAccount || px.address || 'anon'
    return `pocketx-chat-${agentId}-${who.toLowerCase()}`
  }, [agentId, px.smartAccount, px.address])

  useEffect(() => {
    if (!sessionKey) return
    try {
      const saved = localStorage.getItem(sessionKey)
      if (saved) setMessages(JSON.parse(saved) as ChatMessage[])
    } catch { /* ignore */ }
  }, [sessionKey, setMessages])

  useEffect(() => {
    if (!sessionKey || messages.length === 0) return
    try {
      localStorage.setItem(sessionKey, JSON.stringify(messages.slice(-100)))
    } catch { /* ignore */ }
  }, [messages, sessionKey])

  // 鉴权就绪且选中 agent → 初始化会话（capability 探测 + session/task 恢复）
  useEffect(() => {
    if (!gatewayUrl || !auth.accessToken || !agentId || !sessionKey) return
    initSession({
      agentId,
      gatewayUrl,
      accessToken: auth.accessToken,
      sessionKey,
      enableMemory: true,
      onError: (e) => setError(e),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.accessToken, agentId, sessionKey])

  const handleSend = async () => {
    const msg = input.trim()
    if (!msg || isStreaming) return
    if (!agentId) { setError(t('pocketx.chatNoAgent')); return }
    if (!auth.accessToken) { setError(t('pocketx.chatNotAuthed')); return }
    setInput('')
    setError(null)
    try {
      const history = messages.slice(-20)
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
      await sendMessage(msg, {
        agentId,
        gatewayUrl,
        accessToken: auth.accessToken,
        enableMemory: true,
        onClarification: (q) => setClarification(q),
        onOnchainApproval: (a) => setOnchainApproval(a),
        onError: (e) => setError(e),
      }, history)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleClarificationSubmit = async () => {
    const question = clarification
    const answer = clarificationAnswer.trim()
    if (!question || !answer || !auth.accessToken || !agentId) return
    setClarification(null)
    setClarificationAnswer('')
    try {
      const history = messages.slice(-20)
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
      await sendMessage(`${question}\n我的回答：${answer}`, {
        agentId,
        gatewayUrl,
        accessToken: auth.accessToken,
        enableMemory: true,
        onClarification: (q) => setClarification(q),
        onOnchainApproval: (a) => setOnchainApproval(a),
        onError: (e) => setError(e),
      }, history)
    } catch {
      setClarification(question)
    }
  }

  const selectedAgent = agents.find(a => a.id === agentId)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-lg glass-card p-6 rounded-2xl flex flex-col max-h-[85vh]">
        <button onClick={onClose} className="absolute top-3 right-3 p-1.5 text-text-muted hover:text-text-primary rounded-lg transition-colors">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-primary to-brand-primary/60 flex items-center justify-center">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <h3 className="font-semibold text-text-primary">{t('pocketx.chatTitle')}</h3>
        </div>

        {/* Agent 选择器 */}
        <div className="relative mb-3">
          <button
            onClick={() => setSelectorOpen(o => !o)}
            className="w-full flex items-center justify-between px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary focus:outline-none focus:border-brand-primary/50"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Bot className="w-3.5 h-3.5 text-brand-primary shrink-0" />
              <span className="truncate">{selectedAgent?.name || t('pocketx.chatChooseAgent')}</span>
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-text-muted shrink-0" />
          </button>
          {selectorOpen && (
            <>
              <div className="absolute inset-0 z-10" onClick={() => setSelectorOpen(false)} />
              <div className="absolute top-full left-0 right-0 mt-1 z-20 max-h-48 overflow-y-auto glass-card p-1 rounded-lg">
                {agentsLoading && (
                  <div className="flex items-center justify-center gap-2 p-3 text-xs text-text-muted">
                    <Loader2 className="w-3 h-3 animate-spin" /> {t('common.loading')}
                  </div>
                )}
                {agents.map(a => (
                  <button
                    key={a.id}
                    onClick={() => { setAgentId(a.id); setSelectorOpen(false); setError(null) }}
                    className={`w-full text-left px-3 py-2 rounded-md text-sm hover:bg-white/5 transition-colors ${a.id === agentId ? 'bg-brand-primary/10 text-brand-primary' : 'text-text-primary'}`}
                  >
                    <span className="block truncate">{a.name}</span>
                    <span className="block text-[11px] text-text-muted truncate">#{a.id}{a.description ? ` · ${a.description}` : ''}</span>
                  </button>
                ))}
                {!agentsLoading && agents.length === 0 && (
                  <div className="p-3 text-xs text-text-muted text-center">{t('pocketx.chatNoAgents')}</div>
                )}
              </div>
            </>
          )}
        </div>

        {/* 消息区 */}
        <div className="flex-1 overflow-y-auto space-y-3 min-h-[200px]">
          {messages.length === 0 ? (
            <div className="text-center py-10">
              <div className="w-12 h-12 rounded-xl bg-brand-primary/10 flex items-center justify-center mx-auto mb-3">
                <Bot className="w-6 h-6 text-brand-primary" />
              </div>
              <p className="text-sm text-text-secondary">{t('pocketx.chatEmpty')}</p>
              <p className="text-xs text-text-muted mt-1">{t('pocketx.chatHint')}</p>
            </div>
          ) : (
            messages.map(msg => <MessageBubble key={msg.id} msg={msg} />)
          )}
          {isStreaming && !thinkingText && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-3 bg-white/5 border border-white/5 text-text-muted text-sm flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('pocketx.chatThinking')}
              </div>
            </div>
          )}
          {thinkingText && (
            <div className="flex justify-center">
              <span className="text-xs text-text-muted bg-white/5 rounded-full px-3 py-1">{thinkingText}</span>
            </div>
          )}
          {clarification && (
            <div className="flex justify-start">
              <div className="max-w-full rounded-2xl px-4 py-3 bg-accent-cyan/10 border border-accent-cyan/20">
                <div className="text-sm font-medium text-accent-cyan mb-1">{t('pocketx.chatClarify')}</div>
                <div className="whitespace-pre-wrap text-sm leading-relaxed mb-3">{clarification}</div>
                <div className="flex gap-2">
                  <input
                    value={clarificationAnswer}
                    onChange={e => setClarificationAnswer(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleClarificationSubmit()}
                    placeholder={t('pocketx.chatClarifyPlaceholder')}
                    className="flex-1 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40 placeholder:text-text-muted"
                  />
                  <button onClick={handleClarificationSubmit} disabled={!clarificationAnswer.trim()}
                    className="px-4 py-2 bg-accent-cyan/20 hover:bg-accent-cyan/30 text-accent-cyan rounded-lg text-sm transition-colors disabled:opacity-30">
                    {t('pocketx.chatAnswer')}
                  </button>
                </div>
              </div>
            </div>
          )}
          {error && (
            <div className="flex items-start gap-2 p-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 break-words">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="flex-1 break-words">{error}</span>
            </div>
          )}
        </div>

        {/* 输入区 */}
        <div className="mt-3 pt-3 border-t border-white/5">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder={t('pocketx.chatPlaceholder')}
              className="flex-1 px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-primary/50"
            />
            {isStreaming ? (
              <button onClick={stopStreaming}
                className="px-4 py-2.5 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-400 rounded-lg transition-colors"
                title={t('common.stop')}>
                <Square className="w-4 h-4" />
              </button>
            ) : (
              <button onClick={handleSend} disabled={!input.trim() || !agentId || !auth.accessToken}
                className="px-4 py-2.5 bg-brand-primary hover:bg-brand-primary/90 disabled:opacity-30 text-white rounded-lg transition-colors">
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
          {messages.length > 0 && (
            <div className="mt-2 flex items-center justify-between text-xs text-text-muted">
              <button onClick={() => { clearMessages(); setError(null) }} className="hover:text-text-primary transition-colors">
                {t('pocketx.chatClear')}
              </button>
              {auth.isLoading && <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> {t('pocketx.chatAuthing')}</span>}
              {!auth.isAuthenticated && !auth.isLoading && <span>{t('pocketx.chatNotAuthed')}</span>}
            </div>
          )}
        </div>
      </div>
      {onchainApproval && (
        <OnchainApprovalModal
          approval={onchainApproval}
          gatewayUrl={gatewayUrl}
          onClose={() => setOnchainApproval(null)}
        />
      )}
    </div>
  )
}
