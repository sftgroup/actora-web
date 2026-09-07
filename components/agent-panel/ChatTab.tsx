'use client'

// ---------------------------------------------------------------------------
// Agent 面板 · 对话板块（C-5 内嵌对话）
// ---------------------------------------------------------------------------
// 左侧：自有 Agent 列表（点击切换会话 Agent）
// 右侧：内嵌对话窗口 —— 复用 useAgentChat（并行任务 / SSE 流式）+ MessageBubble，
//       会话按 Agent 持久化到 localStorage；不展示传统 Web3 功能。
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { Brain, Loader2, MessageSquare, Send, Square, Trash2, ArrowRight, Wallet } from 'lucide-react'
import type { AgentInfo } from '@/hooks/aimarket/useAgentRegistry'
import type { SessionSummary } from '@/hooks/user/useSessionHistory'
import type { OnChainApprovalPayload } from '@/hooks/useAgentChat'
import { useAgentChat } from '@/hooks/useAgentChat'
import { GATEWAY_URL } from '@/lib/gateway'
import { MessageBubble } from '@/components/chat/MessageBubble'
import { TaskCard } from '@/components/chat/TaskCard'
import { OnchainApprovalModal } from '@/components/a2a/OnchainApprovalModal'
import type { AgentNameFn } from './shared'

/** 内嵌对话窗口 —— 以 key=agentId 挂载，切换 Agent 时自动重置会话。 */
function AgentChatPane({ agent, accessToken }: {
  agent: AgentInfo
  accessToken: string
}) {
  const { t } = useTranslation()
  const [input, setInput] = useState('')
  const [clarification, setClarification] = useState<string | null>(null)
  const [clarificationAnswer, setClarificationAnswer] = useState('')
  const [onchainApproval, setOnchainApproval] = useState<OnChainApprovalPayload | null>(null)
  const [initError, setInitError] = useState<string | null>(null)

  const {
    messages, isStreaming, thinkingText, sendMessage, stopStreaming, clearMessages,
    tasks, initSession, cancelTask,
  } = useAgentChat()

  const sessionKey = `actora-panel-chat-${agent.id}`
  const [initDone, setInitDone] = useState(false)

  // 初始化会话（能力探测 + 会话/任务恢复）
  useEffect(() => {
    if (!accessToken || initDone) return
    initSession({
      agentId: agent.id,
      gatewayUrl: GATEWAY_URL,
      accessToken,
      sessionKey,
      enableMemory: true,
      onError: (e) => setInitError(e),
    }).finally(() => setInitDone(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, agent.id])

  const handleSend = useCallback(async () => {
    const text = input.trim()
    if (!text || isStreaming) return
    setInput('')
    const history = messages.slice(-20)
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
    await sendMessage(text, {
      agentId: agent.id,
      gatewayUrl: GATEWAY_URL,
      accessToken,
      enableMemory: true,
      onClarification: (q) => setClarification(q),
      onOnchainApproval: (a) => setOnchainApproval(a),
      onError: (e) => setInitError(e),
    }, history)
  }, [input, isStreaming, messages, sendMessage, agent.id, accessToken])

  const handleClarification = useCallback(async () => {
    const q = clarification
    const answer = clarificationAnswer.trim()
    if (!q || !answer) return
    setClarification(null)
    setClarificationAnswer('')
    const history = messages.slice(-20)
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
    await sendMessage(`${q}\n我的回答：${answer}`, {
      agentId: agent.id,
      gatewayUrl: GATEWAY_URL,
      accessToken,
      enableMemory: true,
      onClarification: (qq) => setClarification(qq),
    }, history)
  }, [clarification, clarificationAnswer, messages, sendMessage, agent.id, accessToken])

  const name = agent.metadata?.name || agent.name || `Agent #${agent.id}`

  return (
    <div className="glass-card flex flex-col h-[520px] overflow-hidden">
      {/* 对话头部 */}
      <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-accent-cyan/10 flex items-center justify-center flex-shrink-0">
            <Brain className="w-4 h-4 text-accent-cyan" />
          </div>
          <div className="min-w-0">
            <div className="font-medium text-sm truncate">{name}</div>
            <div className="text-[11px] text-text-muted">{tasks.length > 0 ? t('chatTab.taskCount', { count: tasks.length }) : t('chatTab.memoryEnabled')} · Agent #{agent.id}</div>
          </div>
        </div>
        <button
          onClick={clearMessages}
          disabled={messages.length === 0}
          className="p-2 rounded-lg hover:bg-white/5 text-text-muted hover:text-red-400 transition-colors disabled:opacity-30"
          title={t('chatTab.clearChat')}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* 消息区 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {initError && (
          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">{initError}</div>
        )}
        {tasks.length > 0 && (
          <div className="space-y-2">
            {[...tasks].reverse().slice(0, 10).map(t => (
              <TaskCard key={t.id} task={t} onCancel={(id) => cancelTask(id)} />
            ))}
          </div>
        )}
        {messages.length === 0 && !isStreaming ? (
          <div className="text-center py-16">
            <MessageSquare className="w-10 h-10 text-text-muted mx-auto mb-3 opacity-30" />
            <p className="text-sm text-text-secondary mb-1">{t('chatTab.startChatWith', { name })}</p>
            <p className="text-xs text-text-muted">{t('chatTab.chatHint')}</p>
          </div>
        ) : (
          messages.map(m => <MessageBubble key={m.id} msg={m} />)
        )}
        {(isStreaming || thinkingText) && (
          <div className="flex justify-start">
            <div className="rounded-2xl px-4 py-2.5 bg-white/5 border border-white/5 text-text-muted text-sm flex items-center gap-2">
              <Brain className="w-3.5 h-3.5 animate-pulse" />
              {thinkingText || t('chatTab.thinking')}
            </div>
          </div>
        )}
        {clarification && (
          <div className="flex justify-start">
            <div className="max-w-2xl rounded-2xl px-4 py-3 bg-accent-cyan/10 border border-accent-cyan/20">
              <div className="text-sm font-medium text-accent-cyan mb-1">{t('pocketx.chatClarify')}</div>
              <div className="whitespace-pre-wrap text-sm leading-relaxed mb-3">{clarification}</div>
              <div className="flex gap-2">
                <input
                  value={clarificationAnswer}
                  onChange={e => setClarificationAnswer(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleClarification()}
                  placeholder={t('pocketx.chatClarifyPlaceholder')}
                  className="flex-1 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40 placeholder:text-text-muted"
                />
                <button
                  onClick={handleClarification}
                  disabled={!clarificationAnswer.trim()}
                  className="px-4 py-2 bg-accent-cyan/20 hover:bg-accent-cyan/30 text-accent-cyan rounded-lg text-sm transition-colors disabled:opacity-30"
                >
                  {t('pocketx.chatAnswer')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 输入区 */}
      <div className="p-3 border-t border-white/5 shrink-0">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder={t('chatTab.messagePlaceholder', { name })}
            className="flex-1 px-3.5 py-2.5 bg-white/5 border border-white/5 rounded-xl text-sm focus:outline-none focus:border-accent-cyan/40 placeholder:text-text-muted"
          />
          {isStreaming ? (
            <button
              onClick={stopStreaming}
              className="px-4 py-2.5 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-400 rounded-xl transition-colors"
              title={t('common.stop')}
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!input.trim()}
              className="px-4 py-2.5 bg-accent-purple hover:bg-accent-purple/90 disabled:opacity-30 text-white rounded-xl transition-colors"
              title={t('chatTab.send')}
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {onchainApproval && (
        <OnchainApprovalModal
          approval={onchainApproval}
          gatewayUrl={GATEWAY_URL}
          onClose={() => setOnchainApproval(null)}
        />
      )}
    </div>
  )
}

export default function ChatTab({ sessions, loading, agentName, accessToken, agents }: {
  sessions: SessionSummary[]
  loading: boolean
  agentName: AgentNameFn
  accessToken: string | null
  agents: AgentInfo[]
}) {
  const { t } = useTranslation()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = useMemo(
    () => agents.find(a => a.id === selectedId) ?? agents[0] ?? null,
    [agents, selectedId],
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
    )
  }

  if (!accessToken) {
    return (
      <div className="text-center py-16 glass-card">
        <Wallet className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">{t('chatTab.connectHint')}</p>
        <p className="text-xs text-text-muted mb-4">{t('chatTab.recentSessionsCount', { count: sessions.length })}</p>
        <Link href="/user/chat" className="btn-primary text-sm inline-block"><MessageSquare className="w-4 h-4" /> {t('chatTab.goToChat')}</Link>
      </div>
    )
  }

  if (agents.length === 0) {
    return (
      <div className="text-center py-16 glass-card">
        <MessageSquare className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
        <p className="text-text-secondary mb-4">{t('chatTab.noOwnAgents')}</p>
        <Link href="/studio" className="btn-primary text-sm inline-block"><Brain className="w-4 h-4" /> {t('chatTab.createAgent')}</Link>
      </div>
    )
  }

  return (
    <div className="flex gap-4 h-[560px]">
      {/* 左侧：Agent 列表 + 会话入口 */}
      <div className="w-52 shrink-0 flex flex-col gap-2">
        <div className="space-y-1.5 overflow-y-auto flex-1">
          {agents.map(a => {
            const active = selected?.id === a.id
            return (
              <button
                key={a.id}
                onClick={() => setSelectedId(a.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-all ${
                  active
                    ? 'bg-accent-cyan/10 ring-1 ring-accent-cyan/20'
                    : 'bg-white/3 hover:bg-white/5'
                }`}
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${active ? 'bg-accent-cyan/15' : 'bg-white/5'}`}>
                  <Brain className={`w-3.5 h-3.5 ${active ? 'text-accent-cyan' : 'text-text-muted'}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm truncate">{a.metadata?.name || a.name || `Agent #${a.id}`}</div>
                  <div className="text-[10px] text-text-muted">#{a.id}</div>
                </div>
              </button>
            )
          })}
        </div>
        <Link href="/user/chat/history" className="btn-secondary text-xs py-2 inline-flex items-center justify-center gap-1.5">
          {t('chatTab.allSessions')} <ArrowRight className="w-3 h-3" />
        </Link>
        {sessions.length > 0 && (
          <div className="glass-card p-3">
            <div className="text-[11px] font-medium text-text-muted mb-2">{t('chatTab.recentSessions')}</div>
            <div className="space-y-1.5">
              {sessions.slice(0, 3).map(s => (
                <Link key={String(s.session_id)} href={`/user/chat/${s.agent_id}`}
                  className="block text-xs text-text-secondary hover:text-accent-cyan truncate">
                  {agentName(s.agent_id)}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 右侧：内嵌对话 */}
      <div className="flex-1 min-w-0">
        {selected ? (
          <AgentChatPane key={selected.id} agent={selected} accessToken={accessToken} />
        ) : (
          <div className="glass-card h-full flex items-center justify-center text-text-muted text-sm">{t('chatTab.selectAgentHint')}</div>
        )}
      </div>
    </div>
  )
}
