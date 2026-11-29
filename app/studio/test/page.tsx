// ---------------------------------------------------------------------------
// app/studio/test/page.tsx — Step 5: 测试我的 Agent（T4）
// ---------------------------------------------------------------------------
// 平台代 owner 向自己的 MCP 端点发 JSON-RPC：先拉工具列表，再选一个工具试调用，
// 请求 / 响应原样回放。后端：POST /api/v1/agents/:chain/:agentId/mcp-test
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, FlaskConical, Loader2, Play, RefreshCw } from 'lucide-react'
import { useStudio } from '@/components/studio/StudioContext'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { CHAINS as CHAIN_META, PUBLIC_CHAINS } from '@/lib/chains'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'

/** 可测试的 Agent 链：三条市场链（元数据来自链注册表）+ 平台库（central，负 ID）。 */
const TEST_CHAINS = ['central', ...PUBLIC_CHAINS] as const

interface ToolDef {
  name: string
  description?: string
  inputSchema?: { type?: string; properties?: Record<string, { type?: string }>; required?: string[] }
}

interface TestResult {
  chain: string
  agentId: number
  endpoint: string
  latencyMs: number
  request: unknown
  response: { status: number; ok: boolean; body: unknown }
  tools?: ToolDef[]
  text?: string
}

/** 按 inputSchema 生成一个可编辑的参数骨架，省去手写空对象。 */
function argsTemplate(tool: ToolDef | undefined): string {
  const props = tool?.inputSchema?.properties ?? {}
  const skeleton: Record<string, unknown> = {}
  for (const [key, schema] of Object.entries(props)) {
    const type = schema?.type
    skeleton[key] = type === 'number' || type === 'integer' ? 0
      : type === 'boolean' ? false
        : type === 'array' ? []
          : type === 'object' ? {}
            : ''
  }
  return JSON.stringify(skeleton, null, 2)
}

export default function TestAgentPage() {
  const { t } = useTranslation()
  const { publishedAgentId, publishedChain } = useStudio()
  const { accessToken, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [chain, setChain] = useState<string>('bsc')
  const [agentId, setAgentId] = useState<string>('')
  const [endpoint, setEndpoint] = useState('')
  const [tools, setTools] = useState<ToolDef[]>([])
  const [selected, setSelected] = useState('')
  const [argsJson, setArgsJson] = useState('{}')
  const [result, setResult] = useState<TestResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'list' | 'call' | null>(null)

  // 预填：URL 参数（从发布页跳转）优先，其次用本次发布会话里的 agentId。
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const qChain = q.get('chain')
    const qAgentId = q.get('agentId')
    if (qChain && (TEST_CHAINS as readonly string[]).includes(qChain)) setChain(qChain)
    else if (publishedChain) setChain(publishedChain)
    if (qAgentId) setAgentId(qAgentId)
    else if (publishedAgentId !== null) setAgentId(String(publishedAgentId))
    setEndpoint(q.get('endpoint') ?? '')
  }, [publishedChain, publishedAgentId])

  const selectedTool = useMemo(() => tools.find((tool) => tool.name === selected), [tools, selected])

  const runTest = useCallback(async (method: 'tools/list' | 'tools/call'): Promise<void> => {
    setError(null)
    const id = Number(agentId)
    if (!Number.isInteger(id)) {
      setError(t('studio.testInvalidAgentId'))
      return
    }
    setBusy(method === 'tools/list' ? 'list' : 'call')
    try {
      const token = accessToken ?? (await authenticate())
      if (!token) {
        setError(t('studio.testSignIn'))
        return
      }
      const body: Record<string, unknown> = { method }
      if (endpoint.trim()) body.endpoint = endpoint.trim()
      if (method === 'tools/call') {
        body.tool = selected
        try {
          body.arguments = argsJson.trim() ? JSON.parse(argsJson) : {}
        } catch {
          setError(t('studio.testInvalidJson'))
          return
        }
      }

      const res = await gatewayFetchAuthed(`/api/v1/agents/${chain}/${id}/mcp-test`, {
        method: 'POST',
        token,
        body,
      })
      const data = await res.json().catch(() => null) as (TestResult & { error?: string; message?: string }) | null
      if (!res.ok || !data) {
        setError(`${t(method === 'tools/list' ? 'studio.testLoadFailed' : 'studio.testCallFailed')}: ${data?.error ?? `HTTP ${res.status}`}${data?.message ? ` — ${data.message}` : ''}`)
        return
      }
      setResult(data)
      if (method === 'tools/list') {
        setTools(data.tools ?? [])
        if (!data.tools?.length) {
          setSelected('')
          setArgsJson('{}')
        }
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }, [accessToken, agentId, argsJson, authenticate, chain, endpoint, selected, t])

  const pickTool = (tool: ToolDef) => {
    setSelected(tool.name)
    setArgsJson(argsTemplate(tool))
    setResult(null)
  }

  return (
    <>
      <div className="glass-card p-6 space-y-5">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-accent-cyan" /> {t('studio.testTitle')}
        </h2>
        <p className="text-sm text-text-muted">{t('studio.testDesc')}</p>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs text-text-muted">
            <span>{t('studio.testChain')}</span>
            <select
              value={chain}
              onChange={(e) => setChain(e.target.value)}
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm text-text-primary focus:outline-none focus:border-accent-cyan/40"
            >
              {TEST_CHAINS.map((c) => (
                <option key={c} value={c}>
                  {c === 'central' ? t('studio.testChainCentral') : CHAIN_META[c].label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs text-text-muted">
            <span>{t('studio.testAgentId')}</span>
            <input
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              inputMode="numeric"
              placeholder="-2"
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
            />
          </label>
          <label className="space-y-1 text-xs text-text-muted sm:col-span-3">
            <span>{t('studio.testEndpoint')}</span>
            <input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder={t('studio.testEndpointPlaceholder')}
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
            />
            <span className="block text-[11px] text-text-muted/80">{t('studio.testEndpointHint')}</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => void runTest('tools/list')}
            disabled={busy !== null || !agentId}
            className="btn-secondary text-sm px-4 py-2 flex items-center gap-2 disabled:opacity-40"
          >
            {busy === 'list' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {t('studio.testListTools')}
          </button>
        </div>

        {error && <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400">{error}</div>}

        {tools.length > 0 && (
          <div className="space-y-3">
            <div className="text-sm font-medium">{t('studio.testTools')}</div>
            <div className="flex flex-wrap gap-2">
              {tools.map((tool) => (
                <button
                  key={tool.name}
                  onClick={() => pickTool(tool)}
                  title={tool.description}
                  className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    selected === tool.name
                      ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/30'
                      : 'bg-white/5 text-text-muted border-white/5 hover:border-white/15'
                  }`}
                >
                  {tool.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {tools.length === 0 && result?.tools && (
          <p className="text-sm text-text-muted">{t('studio.testNoTools')}</p>
        )}

        {selected && (
          <div className="space-y-3">
            <div className="text-sm font-medium">{t('studio.testArguments')} · {selected}</div>
            <textarea
              value={argsJson}
              onChange={(e) => setArgsJson(e.target.value)}
              rows={6}
              spellCheck={false}
              className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-cyan/40"
            />
            {selectedTool?.description && <p className="text-xs text-text-muted">{selectedTool.description}</p>}
            <button
              onClick={() => void runTest('tools/call')}
              disabled={busy !== null}
              className="btn-primary text-sm px-4 py-2 flex items-center gap-2 disabled:opacity-40"
            >
              {busy === 'call' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {t('studio.testCall')}
            </button>
          </div>
        )}

        {result && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span className="font-mono break-all">{result.endpoint}</span>
              <span>{t('studio.testLatency', { ms: result.latencyMs })}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <div className="text-xs text-text-muted mb-1">{t('studio.testRequest')}</div>
                <pre className="p-3 rounded-lg bg-black/30 border border-white/5 text-[11px] font-mono overflow-auto max-h-72">
                  {JSON.stringify(result.request, null, 2)}
                </pre>
              </div>
              <div>
                <div className="text-xs text-text-muted mb-1">
                  {t('studio.testResponse')} · HTTP {result.response.status}
                </div>
                <pre className="p-3 rounded-lg bg-black/30 border border-white/5 text-[11px] font-mono overflow-auto max-h-72">
                  {JSON.stringify(result.response.body ?? result.text ?? null, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-start">
        <Link href="/studio/publish" className="btn-secondary text-sm px-4 py-2 flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" /> {t('studio.testBackToPublish')}
        </Link>
      </div>
    </>
  )
}
