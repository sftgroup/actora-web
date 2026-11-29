// ---------------------------------------------------------------------------
// app/sandbox/page.tsx — 沙盒工作室（M2）
// ---------------------------------------------------------------------------
// 开发者在这里管理「未上链」的试用 Agent：
//   · 创建沙盒（负 ID，不上链、不可收费、不进公开目录，每租户上限 3 个）
//   · 探测端点（initialize + tools/list，六类失败码）
//   · 只读自测（tools/list / tools/call；只允许声明 readOnlyHint 的工具）
// 后端：/api/v1/sandbox/*（M1 创建/探测 + M2 列表/自测）
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { AppLayout } from '@/components/layout/AppLayout'
import { useGatewayAuth } from '@/hooks/useGatewayAuth'
import { GATEWAY_URL, gatewayFetchAuthed } from '@/lib/gateway'
import {
  AlertCircle,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  Copy,
  FlaskConical,
  Loader2,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  Rocket,
  Share2,
  ShieldCheck,
  Trash2,
} from 'lucide-react'

interface ProbeResult {
  ok: boolean
  errorCode?: string
  errorDetail?: string
  toolCount?: number
  readOnlyToolCount?: number
  serverName?: string
  latencyMs?: number
}

interface SandboxAgent {
  id: number
  name: string
  description: string
  category: string
  endpoint: string
  probe: ProbeResult | null
  payoutAddress: string | null
  priceUsdCents: number | null
  supersededBy: number | null
}

interface PreflightCheck {
  key: string
  ok: boolean
  detail: string
}

/** 非阻断提示：不影响上线资格，但影响上线后的游客调用能力。 */
interface PreflightWarning {
  key: string
  detail: string
}

interface PreflightState {
  checks: PreflightCheck[]
  warnings: PreflightWarning[]
  ready: boolean
  loading: boolean
}

interface FlowTrial {
  id: number
  method: string
  tool: string | null
  ok: boolean
  latencyMs: number | null
  errorCode: string | null
  /** 入参 / 出参（后端已脱敏并截断到 4000 字符）。 */
  request: string | null
  response: string | null
  createdAt: string | null
}

interface FlowPaid {
  id: number
  payer: string
  amountWei: string
  token: string | null
  rail: string | null
  refId: string | null
  priceUsdCents: number | null
  chain: string | null
  txHash: string | null
  userOpHash: string | null
  createdAt: string | null
}

interface FlowsState {
  loading: boolean
  trial: FlowTrial[]
  paid: FlowPaid[]
}

/** 限次试用链接（M3）：固定 20 次 tools/call、7 天过期、可撤销。 */
interface TrialLink {
  id: number
  token: string
  url: string
  maxCalls: number
  usedCalls: number
  remaining: number
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string | null
}

/** txHash 按结算链打开对应浏览器；未知链只展示哈希文本。 */
const EXPLORERS: Record<string, string> = {
  bsc: 'https://bscscan.com/tx/',
  ethereum: 'https://etherscan.io/tx/',
  base: 'https://basescan.org/tx/',
}

const shortHash = (value: string): string =>
  value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value

/** 留痕里的入参/出参是 JSON 字符串；能解析就展开，纯文本原样显示。 */
const prettyJson = (value: string): string => {
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

/** 预检项 key → i18n（顺序与后端 computePreflight 一致）。 */
const CHECK_LABELS: Record<string, string> = {
  probe: 'sandbox.checkProbe',
  read_only_tool: 'sandbox.checkReadOnly',
  self_tests: 'sandbox.checkSelfTests',
  payout_address: 'sandbox.checkPayout',
  pricing: 'sandbox.checkPricing',
}

interface ToolDef {
  name: string
  description?: string
  annotations?: { readOnlyHint?: boolean }
  inputSchema?: { properties?: Record<string, { type?: string }> }
}

interface TestResult {
  agentId: number
  endpoint: string
  method: string
  latencyMs: number
  request: unknown
  response: { status: number; ok: boolean; body: unknown }
  tools?: ToolDef[]
  text?: string
}

export default function SandboxPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { accessToken, authenticate } = useGatewayAuth(GATEWAY_URL, { lazy: true })

  const [agents, setAgents] = useState<SandboxAgent[]>([])
  const [limit, setLimit] = useState(3)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [form, setForm] = useState({ name: '', description: '', category: 'other', endpoint: '' })
  const [creating, setCreating] = useState(false)
  const [probing, setProbing] = useState<number | null>(null)

  const [activeId, setActiveId] = useState<number | null>(null)
  const [tools, setTools] = useState<ToolDef[]>([])
  const [selectedTool, setSelectedTool] = useState('')
  const [argsJson, setArgsJson] = useState('{}')
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<TestResult | null>(null)

  // 上线预检（M4）：每个沙盒一份结果，资金输入单独存，保存后重新刷新预检。
  const [preflights, setPreflights] = useState<Record<number, PreflightState>>({})
  const [funding, setFunding] = useState<Record<number, { payoutAddress: string; price: string }>>({})
  const [savingFunding, setSavingFunding] = useState<number | null>(null)
  // 未配置开发者 LLM Key 时，跳转 Studio 前二次确认。
  const [pendingGoLive, setPendingGoLive] = useState<number | null>(null)

  // 调用流水（M5）：试用自测 + 上线后的按次付费，按沙盒 ID 聚合。
  const [flows, setFlows] = useState<Record<number, FlowsState>>({})

  // 试用链接（M3）：每个沙盒一份列表；trialBusy 同时用于「创建」和「撤销」。
  const [trialLinks, setTrialLinks] = useState<Record<number, TrialLink[]>>({})
  const [trialLoading, setTrialLoading] = useState<number | null>(null)
  const [trialBusy, setTrialBusy] = useState<number | null>(null)
  const [copiedLinkId, setCopiedLinkId] = useState<number | null>(null)

  const resolveToken = useCallback(async (): Promise<string | null> => {
    const token = accessToken ?? (await authenticate())
    if (!token) setError(t('sandbox.signIn'))
    return token ?? null
  }, [accessToken, authenticate, t])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed('/api/v1/sandbox/agents', { token })
      const data = await res.json().catch(() => null) as { agents?: SandboxAgent[]; limit?: number; error?: string } | null
      if (!res.ok || !data) {
        setError(`${t('sandbox.loadFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        return
      }
      setAgents(data.agents ?? [])
      if (typeof data.limit === 'number') setLimit(data.limit)
      // 收款地址 / 按次价是预检的最后两项，从列表结果回填输入框。
      setFunding((prev) => {
        const next = { ...prev }
        for (const agent of data.agents ?? []) {
          if (!next[agent.id]) {
            next[agent.id] = {
              payoutAddress: agent.payoutAddress ?? '',
              price: typeof agent.priceUsdCents === 'number' && agent.priceUsdCents > 0
                ? (agent.priceUsdCents / 100).toFixed(2)
                : '',
            }
          }
        }
        return next
      })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [resolveToken, t])

  useEffect(() => { void load() }, [load])

  const create = useCallback(async () => {
    setError(null)
    if (!form.name.trim() || !form.endpoint.trim()) {
      setError(t('sandbox.requiredFields'))
      return
    }
    setCreating(true)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed('/api/v1/sandbox/agents', {
        method: 'POST',
        token,
        body: {
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim() || 'other',
          endpoint: form.endpoint.trim(),
        },
      })
      const data = await res.json().catch(() => null) as { error?: string; message?: string } | null
      if (!res.ok) {
        setError(`${t('sandbox.createFailed')}: ${data?.error ?? `HTTP ${res.status}`}${data?.message ? ` — ${data.message}` : ''}`)
        return
      }
      setForm({ name: '', description: '', category: 'other', endpoint: '' })
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCreating(false)
    }
  }, [form, load, resolveToken, t])

  const probe = useCallback(async (id: number) => {
    setError(null)
    setProbing(id)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/probe`, { method: 'POST', token })
      const data = await res.json().catch(() => null) as { probe?: ProbeResult; error?: string; message?: string } | null
      if (!res.ok || !data?.probe) {
        setError(`${t('sandbox.probeFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        return
      }
      setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, probe: data.probe! } : a)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setProbing(null)
    }
  }, [resolveToken, t])

  const runTest = useCallback(async (id: number, method: 'tools/list' | 'tools/call') => {
    setError(null)
    setTesting(true)
    setActiveId(id)
    try {
      const token = await resolveToken()
      if (!token) return
      const body: Record<string, unknown> = { method }
      if (method === 'tools/call') {
        if (!selectedTool) {
          setError(t('sandbox.pickTool'))
          return
        }
        try {
          body.tool = selectedTool
          body.arguments = argsJson.trim() ? JSON.parse(argsJson) : {}
        } catch {
          setError(t('sandbox.invalidJson'))
          return
        }
      }
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/test`, { method: 'POST', token, body })
      const data = await res.json().catch(() => null) as (TestResult & { error?: string; message?: string; retryAfter?: number }) | null
      if (!res.ok || !data) {
        if (data?.error === 'RATE_LIMITED') {
          setError(t('sandbox.rateLimited'))
        } else {
          setError(`${t('sandbox.testFailed')}: ${data?.error ?? `HTTP ${res.status}`}${data?.message ? ` — ${data.message}` : ''}`)
        }
        return
      }
      setResult(data)
      if (method === 'tools/list') setTools(data.tools ?? [])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTesting(false)
    }
  }, [argsJson, resolveToken, selectedTool, t])

  const runPreflight = useCallback(async (id: number) => {
    setError(null)
    setPreflights((prev) => ({ ...prev, [id]: { checks: [], warnings: [], ready: false, loading: true } }))
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/preflight`, { token })
      const data = await res.json().catch(() => null) as
        | { checks?: PreflightCheck[]; warnings?: PreflightWarning[]; ready?: boolean; error?: string }
        | null
      if (!res.ok || !data?.checks) {
        setError(`${t('sandbox.preflightFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        setPreflights((prev) => {
          const next = { ...prev }
          delete next[id]
          return next
        })
        return
      }
      setPreflights((prev) => ({
        ...prev,
        [id]: {
          checks: data.checks!,
          warnings: data.warnings ?? [],
          ready: data.ready === true,
          loading: false,
        },
      }))
    } catch (err) {
      setError((err as Error).message)
    }
  }, [resolveToken, t])

  const saveFunding = useCallback(async (id: number) => {
    setError(null)
    const entry = funding[id]
    const payoutAddress = entry?.payoutAddress.trim() ?? ''
    const priceUsdCents = entry?.price ? Math.round(Number(entry.price) * 100) : 0
    if (!payoutAddress || !Number.isFinite(priceUsdCents) || priceUsdCents <= 0) {
      setError(t('sandbox.invalidFunding'))
      return
    }
    setSavingFunding(id)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}`, {
        method: 'PATCH',
        token,
        body: { payoutAddress, priceUsdCents },
      })
      const data = await res.json().catch(() => null) as
        | { checks?: PreflightCheck[]; warnings?: PreflightWarning[]; ready?: boolean; error?: string; message?: string }
        | null
      if (!res.ok || !data?.checks) {
        setError(`${t('sandbox.saveFailed')}: ${data?.error ?? `HTTP ${res.status}`}${data?.message ? ` — ${data.message}` : ''}`)
        return
      }
      setPreflights((prev) => ({
        ...prev,
        [id]: {
          checks: data.checks!,
          warnings: data.warnings ?? [],
          ready: data.ready === true,
          loading: false,
        },
      }))
      setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, payoutAddress, priceUsdCents } : a)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSavingFunding(null)
    }
  }, [funding, resolveToken, t])

  // 未配置 LLM Key 时，上线后游客/x402 调用会失败；先确认再进 Studio。
  const goLive = useCallback((id: number) => {
    const warnings = preflights[id]?.warnings ?? []
    if (warnings.some((w) => w.key === 'llm_key')) {
      setPendingGoLive(id)
      return
    }
    router.push(`/studio/basics?fromSandbox=${id}`)
  }, [preflights, router])

  const loadFlows = useCallback(async (id: number) => {
    setError(null)
    setFlows((prev) => ({
      ...prev,
      [id]: { loading: true, trial: prev[id]?.trial ?? [], paid: prev[id]?.paid ?? [] },
    }))
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/flows`, { token })
      const data = await res.json().catch(() => null) as
        | { trial?: FlowTrial[]; paid?: FlowPaid[]; error?: string }
        | null
      if (!res.ok || !data) {
        setError(`${t('sandbox.flowsFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        setFlows((prev) => {
          const next = { ...prev }
          delete next[id]
          return next
        })
        return
      }
      setFlows((prev) => ({
        ...prev,
        [id]: { loading: false, trial: data.trial ?? [], paid: data.paid ?? [] },
      }))
    } catch (err) {
      setError((err as Error).message)
    }
  }, [resolveToken, t])

  const loadTrialLinks = useCallback(async (id: number) => {
    setError(null)
    setTrialLoading(id)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/trial-links`, { token })
      const data = await res.json().catch(() => null) as { links?: TrialLink[]; error?: string } | null
      if (!res.ok || !data) {
        setError(`${t('sandbox.trialLoadFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        return
      }
      setTrialLinks((prev) => ({ ...prev, [id]: data.links ?? [] }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTrialLoading(null)
    }
  }, [resolveToken, t])

  const createTrialLink = useCallback(async (id: number) => {
    setError(null)
    setTrialBusy(id)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${id}/trial-links`, { method: 'POST', token })
      const data = await res.json().catch(() => null) as { link?: TrialLink; error?: string } | null
      if (!res.ok || !data?.link) {
        setError(`${t('sandbox.trialCreateFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        return
      }
      setTrialLinks((prev) => ({ ...prev, [id]: [data.link!, ...(prev[id] ?? [])] }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTrialBusy(null)
    }
  }, [resolveToken, t])

  const revokeTrialLink = useCallback(async (agentId: number, linkId: number) => {
    setError(null)
    setTrialBusy(linkId)
    try {
      const token = await resolveToken()
      if (!token) return
      const res = await gatewayFetchAuthed(`/api/v1/sandbox/agents/${agentId}/trial-links/${linkId}`, {
        method: 'DELETE',
        token,
      })
      const data = await res.json().catch(() => null) as { link?: TrialLink; error?: string } | null
      if (!res.ok || !data?.link) {
        setError(`${t('sandbox.trialRevokeFailed')}: ${data?.error ?? `HTTP ${res.status}`}`)
        return
      }
      setTrialLinks((prev) => ({
        ...prev,
        [agentId]: (prev[agentId] ?? []).map((link) => (link.id === linkId ? data.link! : link)),
      }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTrialBusy(null)
    }
  }, [resolveToken, t])

  const copyTrialLink = useCallback(async (link: TrialLink) => {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopiedLinkId(link.id)
      window.setTimeout(() => setCopiedLinkId((current) => (current === link.id ? null : current)), 1500)
    } catch {
      setError(t('sandbox.trialCopyFailed'))
    }
  }, [t])

  const pickTool = (tool: ToolDef) => {
    setSelectedTool(tool.name)
    const props = tool.inputSchema?.properties ?? {}
    const skeleton: Record<string, unknown> = {}
    for (const [key, schema] of Object.entries(props)) {
      skeleton[key] = schema?.type === 'number' || schema?.type === 'integer'
        ? 0
        : schema?.type === 'boolean'
          ? false
          : schema?.type === 'array'
            ? []
            : schema?.type === 'object'
              ? {}
              : ''
    }
    setArgsJson(JSON.stringify(skeleton, null, 2))
  }

  const readOnlyTools = tools.filter((tool) => tool.annotations?.readOnlyHint === true)

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto py-8 px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold flex items-center gap-2">
              <Boxes className="w-6 h-6 text-accent-cyan" /> {t('sandbox.title')}
            </h1>
            <p className="mt-1 text-sm text-text-muted">{t('sandbox.subtitle')}</p>
          </div>
          <Link href="/studio/basics" className="btn-secondary text-sm px-4 py-2 flex items-center gap-2 shrink-0 self-start">
            <ArrowLeft className="w-4 h-4" /> {t('sandbox.backToStudio')}
          </Link>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        <section className="glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium flex items-center gap-2">
              <Plus className="w-4 h-4 text-accent-cyan" /> {t('sandbox.createTitle')}
            </h2>
            <span className="text-xs text-text-muted">
              {t('sandbox.quota', { used: agents.length, limit })}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-text-muted">
              <span>{t('sandbox.name')}</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
              />
            </label>
            <label className="space-y-1 text-xs text-text-muted">
              <span>{t('sandbox.category')}</span>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
              />
            </label>
            <label className="space-y-1 text-xs text-text-muted sm:col-span-2">
              <span>{t('sandbox.endpoint')}</span>
              <input
                value={form.endpoint}
                onChange={(e) => setForm({ ...form, endpoint: e.target.value })}
                placeholder="https://your-server.com/mcp"
                className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
              />
              <span className="block text-[11px] text-text-muted/80">{t('sandbox.endpointHint')}</span>
            </label>
            <label className="space-y-1 text-xs text-text-muted sm:col-span-2">
              <span>{t('sandbox.description')}</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-sm focus:outline-none focus:border-accent-cyan/40"
              />
            </label>
          </div>
          <button
            onClick={() => void create()}
            disabled={creating}
            className="btn-primary text-sm px-4 py-2 flex items-center gap-2 disabled:opacity-40"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {t('sandbox.create')}
          </button>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">{t('sandbox.listTitle')}</h2>
            <button onClick={() => void load()} className="text-xs text-text-muted hover:text-accent-cyan flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> {t('sandbox.refresh')}
            </button>
          </div>

          {loading && <div className="text-sm text-text-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('sandbox.loading')}</div>}

          {!loading && agents.length === 0 && (
            <p className="text-sm text-text-muted">{t('sandbox.empty')}</p>
          )}

          {agents.map((agent) => (
            <div key={agent.id} className="glass-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{agent.name}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 text-text-muted">#{agent.id}</span>
                    {agent.supersededBy && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-400/10 text-green-400">
                        {t('sandbox.publishedTo', { id: agent.supersededBy })}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-text-muted font-mono break-all">{agent.endpoint}</div>
                </div>
                <div className="flex gap-2 shrink-0 flex-wrap justify-end">
                  <button
                    onClick={() => void loadTrialLinks(agent.id)}
                    disabled={trialLoading === agent.id || Boolean(agent.supersededBy)}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {trialLoading === agent.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Share2 className="w-3 h-3" />}
                    {t('sandbox.trialLinks')}
                  </button>
                  <button
                    onClick={() => void loadFlows(agent.id)}
                    disabled={flows[agent.id]?.loading}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {flows[agent.id]?.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Receipt className="w-3 h-3" />}
                    {t('sandbox.flows')}
                  </button>
                  <button
                    onClick={() => void runPreflight(agent.id)}
                    disabled={Boolean(agent.supersededBy) || preflights[agent.id]?.loading}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {preflights[agent.id]?.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Rocket className="w-3 h-3" />}
                    {t('sandbox.preflight')}
                  </button>
                  <button
                    onClick={() => void probe(agent.id)}
                    disabled={probing !== null || Boolean(agent.supersededBy)}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {probing === agent.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <FlaskConical className="w-3 h-3" />}
                    {t('sandbox.probe')}
                  </button>
                  <button
                    onClick={() => void runTest(agent.id, 'tools/list')}
                    disabled={testing || Boolean(agent.supersededBy)}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {testing && activeId === agent.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                    {t('sandbox.test')}
                  </button>
                </div>
              </div>

              {agent.probe && (
                <div className={`text-[11px] flex items-center gap-1.5 ${agent.probe.ok ? 'text-green-400' : 'text-amber-400'}`}>
                  {agent.probe.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                  {agent.probe.ok
                    ? t('sandbox.probeOk', { tools: agent.probe.toolCount ?? 0, readOnly: agent.probe.readOnlyToolCount ?? 0 })
                    : `${agent.probe.errorCode}: ${agent.probe.errorDetail ?? ''}`}
                </div>
              )}

              {preflights[agent.id] && (
                <div className="space-y-3 border-t border-white/5 pt-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-text-muted flex items-center gap-1.5">
                      <Rocket className="w-3 h-3" /> {t('sandbox.preflight')}
                    </div>
                    {preflights[agent.id].loading && (
                      <span className="text-[11px] text-text-muted flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> {t('sandbox.preflightLoading')}
                      </span>
                    )}
                  </div>

                  {!preflights[agent.id].loading && (
                    <>
                      <ul className="space-y-1">
                        {preflights[agent.id].checks.map((check) => (
                          <li
                            key={check.key}
                            className={`text-[11px] flex items-start gap-1.5 ${check.ok ? 'text-green-400' : 'text-amber-400'}`}
                          >
                            {check.ok
                              ? <CheckCircle2 className="w-3 h-3 mt-0.5 shrink-0" />
                              : <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />}
                            <span>
                              {t(CHECK_LABELS[check.key] ?? check.key)}
                              {check.detail && <span className="text-text-muted"> · {check.detail}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {preflights[agent.id].warnings.some((w) => w.key === 'llm_key') && (
                        <div className="p-3 rounded-lg bg-amber-400/5 border border-amber-400/10 text-[11px] text-amber-400 flex items-start gap-2">
                          <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                          <span>
                            {t('sandbox.llmKeyWarning')}{' '}
                            <Link href="/user/settings" className="underline hover:no-underline">
                              {t('sandbox.llmKeyConfigure')}
                            </Link>
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs text-text-muted">
                      <span>{t('sandbox.payoutLabel')}</span>
                      <input
                        value={funding[agent.id]?.payoutAddress ?? ''}
                        onChange={(e) => setFunding((prev) => ({
                          ...prev,
                          [agent.id]: { payoutAddress: e.target.value, price: prev[agent.id]?.price ?? '' },
                        }))}
                        placeholder="0x..."
                        disabled={Boolean(agent.supersededBy)}
                        className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-cyan/40 disabled:opacity-40"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-text-muted">
                      <span>{t('sandbox.priceLabel')}</span>
                      <input
                        value={funding[agent.id]?.price ?? ''}
                        onChange={(e) => setFunding((prev) => ({
                          ...prev,
                          [agent.id]: { payoutAddress: prev[agent.id]?.payoutAddress ?? '', price: e.target.value },
                        }))}
                        inputMode="decimal"
                        placeholder="0.00"
                        disabled={Boolean(agent.supersededBy)}
                        className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs focus:outline-none focus:border-accent-cyan/40 disabled:opacity-40"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <button
                      onClick={() => void saveFunding(agent.id)}
                      disabled={savingFunding === agent.id || Boolean(agent.supersededBy)}
                      className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                    >
                      {savingFunding === agent.id && <Loader2 className="w-3 h-3 animate-spin" />}
                      {t('sandbox.saveFunding')}
                    </button>
                    <button
                      onClick={() => goLive(agent.id)}
                      disabled={!preflights[agent.id].ready || Boolean(agent.supersededBy)}
                      title={preflights[agent.id].ready ? undefined : t('sandbox.notReady')}
                      className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Rocket className="w-3 h-3" /> {t('sandbox.goLive')}
                    </button>
                  </div>
                  <p className="text-[11px] text-text-muted/80">{t('sandbox.goLiveHint')}</p>
                  <p className="text-[11px] text-text-muted/60">{t('sandbox.logsKept')}</p>
                </div>
              )}

              {flows[agent.id] && (
                <div className="space-y-3 border-t border-white/5 pt-3">
                  <div className="text-xs text-text-muted flex items-center gap-1.5">
                    <Receipt className="w-3 h-3" /> {t('sandbox.flows')}
                  </div>

                  <div>
                    <div className="text-[11px] text-text-muted mb-1">{t('sandbox.trialSection')}</div>
                    {flows[agent.id].trial.length === 0 ? (
                      <p className="text-[11px] text-text-muted/70">{t('sandbox.flowsEmpty')}</p>
                    ) : (
                      <ul className="space-y-1">
                        {flows[agent.id].trial.map((row) => (
                          <li key={row.id} className="text-[11px]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={row.ok ? 'text-green-400' : 'text-amber-400'}>
                                {row.ok ? t('sandbox.ok') : t('sandbox.failed')}
                              </span>
                              <span className="font-mono">
                                {row.method}{row.tool ? ` · ${row.tool}` : ''}
                              </span>
                              {row.latencyMs !== null && (
                                <span className="text-text-muted">{row.latencyMs}ms</span>
                              )}
                              {row.errorCode && <span className="text-amber-400">{row.errorCode}</span>}
                              <span className="text-text-muted ml-auto">
                                {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
                              </span>
                            </div>
                            {(row.request || row.response) && (
                              <details className="mt-1 text-text-muted">
                                <summary className="cursor-pointer select-none">{t('sandbox.flowPayload')}</summary>
                                <div className="mt-1 space-y-1.5">
                                  {row.request && (
                                    <div>
                                      <div className="text-text-muted/70">{t('sandbox.flowRequest')}</div>
                                      <pre className="whitespace-pre-wrap break-all rounded bg-black/20 p-2">
                                        {prettyJson(row.request)}
                                      </pre>
                                    </div>
                                  )}
                                  {row.response && (
                                    <div>
                                      <div className="text-text-muted/70">{t('sandbox.flowResponse')}</div>
                                      <pre className="whitespace-pre-wrap break-all rounded bg-black/20 p-2">
                                        {prettyJson(row.response)}
                                      </pre>
                                    </div>
                                  )}
                                </div>
                              </details>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] text-text-muted mb-1">{t('sandbox.paidSection')}</div>
                    {!agent.supersededBy ? (
                      <p className="text-[11px] text-text-muted/70">{t('sandbox.paidLockedHint')}</p>
                    ) : flows[agent.id].paid.length === 0 ? (
                      <p className="text-[11px] text-text-muted/70">{t('sandbox.flowsEmpty')}</p>
                    ) : (
                      <ul className="space-y-1">
                        {flows[agent.id].paid.map((row) => {
                          const proof = row.txHash ?? row.userOpHash
                          const explorer = row.txHash && row.chain ? EXPLORERS[row.chain] : undefined
                          return (
                            <li key={row.id} className="text-[11px] flex items-center gap-2 flex-wrap">
                              <span className="text-green-400">
                                {row.priceUsdCents !== null ? `$${(row.priceUsdCents / 100).toFixed(2)}` : '—'}
                              </span>
                              <span className="font-mono text-text-muted" title={row.payer}>{shortHash(row.payer)}</span>
                              {row.rail && <span className="text-text-muted">{row.rail}</span>}
                              {proof ? (
                                explorer ? (
                                  <a
                                    href={`${explorer}${row.txHash}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-mono text-accent-cyan hover:underline"
                                    title={proof}
                                  >
                                    {shortHash(proof)}
                                  </a>
                                ) : (
                                  <span className="font-mono text-text-muted" title={proof}>{shortHash(proof)}</span>
                                )
                              ) : (
                                <span className="text-text-muted">—</span>
                              )}
                              <span className="text-text-muted ml-auto">
                                {row.createdAt ? new Date(row.createdAt).toLocaleString() : '—'}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {trialLinks[agent.id] && (
                <div className="space-y-3 border-t border-white/5 pt-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs text-text-muted flex items-center gap-1.5">
                      <Share2 className="w-3 h-3" /> {t('sandbox.trialLinks')}
                    </div>
                    <button
                      onClick={() => void createTrialLink(agent.id)}
                      disabled={trialBusy === agent.id || Boolean(agent.supersededBy)}
                      className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                    >
                      {trialBusy === agent.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      {t('sandbox.trialCreate')}
                    </button>
                  </div>
                  <p className="text-[11px] text-text-muted/80">{t('sandbox.trialLinkHint')}</p>
                  {trialLinks[agent.id].length === 0 ? (
                    <p className="text-[11px] text-text-muted/70">{t('sandbox.trialEmpty')}</p>
                  ) : (
                    <ul className="space-y-2">
                      {trialLinks[agent.id].map((link) => (
                        <li key={link.id} className="text-[11px] flex items-center gap-2 flex-wrap">
                          <code className="font-mono break-all">{link.url}</code>
                          <span className={link.revokedAt ? 'text-amber-400' : 'text-text-muted'}>
                            {link.revokedAt
                              ? t('sandbox.trialRevoked')
                              : t('sandbox.trialUsed', { used: link.usedCalls, max: link.maxCalls })}
                          </span>
                          {!link.revokedAt && (
                            <>
                              <button
                                onClick={() => void copyTrialLink(link)}
                                className="text-accent-cyan hover:underline flex items-center gap-0.5"
                              >
                                <Copy className="w-3 h-3" />
                                {copiedLinkId === link.id ? t('sandbox.trialCopied') : t('sandbox.trialCopy')}
                              </button>
                              <button
                                onClick={() => void revokeTrialLink(agent.id, link.id)}
                                disabled={trialBusy === link.id}
                                className="text-red-400 hover:underline flex items-center gap-0.5 disabled:opacity-40"
                              >
                                {trialBusy === link.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                {t('sandbox.trialRevoke')}
                              </button>
                            </>
                          )}
                          <span className="text-text-muted ml-auto">
                            {link.expiresAt ? new Date(link.expiresAt).toLocaleDateString() : '—'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeId === agent.id && (
                <div className="space-y-3 border-t border-white/5 pt-3">
                  <div className="text-xs text-text-muted flex items-center gap-1.5">
                    <ShieldCheck className="w-3 h-3" /> {t('sandbox.readOnlyOnly')}
                  </div>
                  {readOnlyTools.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {readOnlyTools.map((tool) => (
                        <button
                          key={tool.name}
                          onClick={() => pickTool(tool)}
                          title={tool.description}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                            selectedTool === tool.name
                              ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/30'
                              : 'bg-white/5 text-text-muted border-white/5 hover:border-white/15'
                          }`}
                        >
                          {tool.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-text-muted">{t('sandbox.noReadOnlyTools')}</p>
                  )}

                  {selectedTool && (
                    <>
                      <textarea
                        value={argsJson}
                        onChange={(e) => setArgsJson(e.target.value)}
                        rows={5}
                        spellCheck={false}
                        className="w-full px-3 py-2 bg-white/5 border border-white/5 rounded-lg text-xs font-mono focus:outline-none focus:border-accent-cyan/40"
                      />
                      <button
                        onClick={() => void runTest(agent.id, 'tools/call')}
                        disabled={testing}
                        className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
                      >
                        {testing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                        {t('sandbox.run')}
                      </button>
                    </>
                  )}

                  {result && result.agentId === agent.id && (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <div className="text-[11px] text-text-muted mb-1">{t('sandbox.request')}</div>
                        <pre className="p-3 rounded-lg bg-black/30 border border-white/5 text-[11px] font-mono overflow-auto max-h-64">
                          {JSON.stringify(result.request, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-[11px] text-text-muted mb-1">
                          {t('sandbox.response')} · HTTP {result.response.status} · {result.latencyMs}ms
                        </div>
                        <pre className="p-3 rounded-lg bg-black/30 border border-white/5 text-[11px] font-mono overflow-auto max-h-64">
                          {JSON.stringify(result.response.body ?? result.text ?? null, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </section>
      </div>

      {pendingGoLive !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="glass-card max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-400" /> {t('sandbox.llmKeyConfirmTitle')}
            </h3>
            <p className="text-sm text-text-secondary leading-relaxed">{t('sandbox.llmKeyConfirmBody')}</p>
            <div className="flex items-center justify-end gap-2 flex-wrap">
              <button onClick={() => setPendingGoLive(null)} className="btn-secondary text-sm px-4 py-2">
                {t('sandbox.llmKeyConfirmCancel')}
              </button>
              <Link href="/user/settings" className="btn-secondary text-sm px-4 py-2">
                {t('sandbox.llmKeyConfigure')}
              </Link>
              <button
                onClick={() => {
                  const id = pendingGoLive
                  setPendingGoLive(null)
                  router.push(`/studio/basics?fromSandbox=${id}`)
                }}
                className="btn-primary text-sm px-4 py-2"
              >
                {t('sandbox.llmKeyConfirmContinue')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  )
}
