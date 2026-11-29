// ---------------------------------------------------------------------------
// Actora — /sandbox 沙盒工作室（M2）
// ---------------------------------------------------------------------------
// 覆盖：
//   · 列表加载：负 ID、端点、探测结果、配额；
//   · 自测 tools/list 后只展示 readOnlyHint 工具（非只读工具不出现）；
//   · 选中只读工具后 Run → tools/call 请求体带 tool / arguments；
//   · 限速 429 → 单独提示；
//   · 创建表单缺必填 → 提示且不发请求。
// mock：AppLayout（避免钱包/导航依赖）、useGatewayAuth、lib/gateway。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@/lib/i18n'
import SandboxPage from '@/app/sandbox/page'

const state = vi.hoisted(() => ({
  agents: [] as any[],
  limit: 3,
  listOk: true,
  testReply: null as any,
  createOk: true,
  preflight: null as any,
  patchReply: null as any,
  flows: null as any,
  trialLinks: null as any,
  trialCreate: null as any,
  trialRevoke: null as any,
  // 必须保持稳定引用：页面 effect 依赖 authenticate，换引用会触发重复加载并清空错误。
  authenticate: vi.fn(async () => 'jwt'),
  push: vi.fn(),
}))

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push }),
}))

vi.mock('@/hooks/useGatewayAuth', () => ({
  useGatewayAuth: () => ({
    accessToken: 'jwt',
    isLoading: false,
    isAuthenticated: true,
    error: null,
    context: null,
    authenticate: state.authenticate,
    refreshContext: vi.fn(),
  }),
}))

vi.mock('@/lib/gateway', () => ({
  GATEWAY_URL: 'http://localhost:3090',
  gatewayFetchAuthed: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === '/api/v1/sandbox/agents' && (init?.method ?? 'GET') === 'GET') {
      return {
        ok: state.listOk,
        status: state.listOk ? 200 : 500,
        json: async () => (state.listOk ? { limit: state.limit, agents: state.agents } : { error: 'BOOM' }),
      }
    }
    if (path === '/api/v1/sandbox/agents' && init?.method === 'POST') {
      return { ok: state.createOk, status: state.createOk ? 201 : 400, json: async () => ({}) }
    }
    if (path.endsWith('/test')) {
      return {
        ok: state.testReply?.ok ?? true,
        status: state.testReply?.status ?? 200,
        json: async () => state.testReply?.body ?? {},
      }
    }
    if (path.endsWith('/preflight')) {
      return {
        ok: state.preflight?.ok ?? true,
        status: state.preflight?.status ?? 200,
        json: async () => state.preflight?.body ?? {},
      }
    }
    if (path.endsWith('/flows')) {
      return {
        ok: state.flows?.ok ?? true,
        status: state.flows?.status ?? 200,
        json: async () => state.flows?.body ?? {},
      }
    }
    if (path.endsWith('/trial-links') && (init?.method ?? 'GET') === 'GET') {
      return {
        ok: state.trialLinks?.ok ?? true,
        status: state.trialLinks?.status ?? 200,
        json: async () => state.trialLinks?.body ?? { links: [] },
      }
    }
    if (path.endsWith('/trial-links') && init?.method === 'POST') {
      return {
        ok: state.trialCreate?.ok ?? true,
        status: state.trialCreate?.status ?? 201,
        json: async () => state.trialCreate?.body ?? {},
      }
    }
    if (path.includes('/trial-links/') && init?.method === 'DELETE') {
      return {
        ok: state.trialRevoke?.ok ?? true,
        status: state.trialRevoke?.status ?? 200,
        json: async () => state.trialRevoke?.body ?? {},
      }
    }
    if (path.startsWith('/api/v1/sandbox/agents/') && init?.method === 'PATCH') {
      return {
        ok: state.patchReply?.ok ?? true,
        status: state.patchReply?.status ?? 200,
        json: async () => state.patchReply?.body ?? {},
      }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }),
}))

const READ_ONLY_TOOL = {
  name: 'get_weather',
  description: 'Read-only weather lookup',
  annotations: { readOnlyHint: true },
  inputSchema: { properties: { city: { type: 'string' } } },
}
const WRITE_TOOL = {
  name: 'send_money',
  annotations: { readOnlyHint: false },
  inputSchema: { properties: {} },
}

const READY_CHECKS = [
  { key: 'probe', ok: true, detail: '2 tools' },
  { key: 'read_only_tool', ok: true, detail: '1' },
  { key: 'self_tests', ok: true, detail: '3' },
  { key: 'payout_address', ok: true, detail: '0x...' },
  { key: 'pricing', ok: true, detail: '$0.12' },
]

const TRIAL_LINK_ROW = {
  id: 7,
  token: 'abcdefghijklmnopqrstuvwxyz123456',
  url: 'https://gw.example.com/api/v1/trial/abcdefghijklmnopqrstuvwxyz123456',
  maxCalls: 20,
  usedCalls: 3,
  remaining: 17,
  expiresAt: '2026-11-13T00:00:00.000Z',
  revokedAt: null,
  createdAt: '2026-11-06T00:00:00.000Z',
}

const NEW_TRIAL_LINK = {
  ...TRIAL_LINK_ROW,
  id: 8,
  token: 'newtokennewtokennewtoken12345678',
  url: 'https://gw.example.com/api/v1/trial/newtokennewtokennewtoken12345678',
  usedCalls: 0,
  remaining: 20,
}

beforeEach(() => {
  state.agents = [
    {
      id: -12,
      name: 'Weather Trial',
      description: 'trial',
      category: 'other',
      endpoint: 'https://example.com/mcp',
      probe: { ok: true, toolCount: 2, readOnlyToolCount: 1, latencyMs: 30 },
      payoutAddress: null,
      priceUsdCents: null,
      supersededBy: null,
    },
  ]
  state.limit = 3
  state.listOk = true
  state.testReply = { ok: true, status: 200, body: { tools: [READ_ONLY_TOOL, WRITE_TOOL] } }
  state.createOk = true
  state.preflight = { ok: true, status: 200, body: { ready: true, checks: READY_CHECKS } }
  state.patchReply = { ok: true, status: 200, body: { ready: true, checks: READY_CHECKS } }
  state.flows = {
    ok: true,
    status: 200,
    body: {
      sandboxId: -12,
      publishedAgentId: null,
      trial: [
        { id: 1, method: 'tools/call', tool: 'get_weather', ok: true, latencyMs: 42, errorCode: null, createdAt: '2026-11-06T10:00:00Z' },
      ],
      paid: [],
    },
  }
  state.push.mockClear()
  state.trialLinks = { ok: true, status: 200, body: { links: [TRIAL_LINK_ROW] } }
  state.trialCreate = { ok: true, status: 201, body: { link: NEW_TRIAL_LINK } }
  state.trialRevoke = {
    ok: true,
    status: 200,
    body: { link: { ...TRIAL_LINK_ROW, revokedAt: '2026-11-06T12:00:00.000Z' } },
  }
})

describe('/sandbox', () => {
  it('加载列表：展示负 ID、端点、探测结果与配额', async () => {
    render(<SandboxPage />)

    expect(await screen.findByText('Weather Trial')).toBeTruthy()
    expect(screen.getByText('#-12')).toBeTruthy()
    expect(screen.getByText('https://example.com/mcp')).toBeTruthy()
    expect(screen.getByText(/Healthy · 2 tools \(1 read-only\)/)).toBeTruthy()
    expect(screen.getByText('1 / 3 used')).toBeTruthy()
  })

  it('列表加载失败 → 展示错误', async () => {
    state.listOk = false
    render(<SandboxPage />)
    expect(await screen.findByText(/Could not load sandboxes: BOOM/)).toBeTruthy()
  })

  it('自测只列出 readOnlyHint 工具，选中后 tools/call 带上参数', async () => {
    const { gatewayFetchAuthed } = await import('@/lib/gateway')
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Test'))

    // 只读工具出现，写工具被过滤掉。
    expect(await screen.findByText('get_weather')).toBeTruthy()
    expect(screen.queryByText('send_money')).toBeNull()

    fireEvent.click(screen.getByText('get_weather'))
    // 第一个 textarea 是创建表单的描述，第二个才是自测参数。
    const textarea = document.querySelectorAll('textarea')[1] as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: '{"city":"Paris"}' } })
    fireEvent.click(screen.getByText('Run'))

    await waitFor(() => {
      const calls = vi.mocked(gatewayFetchAuthed).mock.calls.filter(([p]) => String(p).endsWith('/test'))
      expect(calls.at(-1)?.[1]?.body).toEqual({
        method: 'tools/call',
        tool: 'get_weather',
        arguments: { city: 'Paris' },
      })
    })
  })

  it('限速 → 单独提示 RATE_LIMITED', async () => {
    state.testReply = { ok: false, status: 429, body: { error: 'RATE_LIMITED' } }
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Test'))
    expect(await screen.findByText(/Too many self-tests/i)).toBeTruthy()
  })

  it('创建缺必填字段 → 提示且不发 POST', async () => {
    const { gatewayFetchAuthed } = await import('@/lib/gateway')
    vi.mocked(gatewayFetchAuthed).mockClear()
    render(<SandboxPage />)

    await screen.findByText('Weather Trial')
    fireEvent.click(screen.getByText('Create sandbox'))

    expect(await screen.findByText('Name and endpoint are required.')).toBeTruthy()
    const posts = vi.mocked(gatewayFetchAuthed).mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts).toHaveLength(0)
  })

  it('上线预检：展示 5 项清单，全绿后跳转 Studio 并带入 fromSandbox', async () => {
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Launch checklist'))

    expect(await screen.findByText('Endpoint probe passing')).toBeTruthy()
    expect(screen.getByText('At least one read-only tool')).toBeTruthy()
    expect(screen.getByText('3 successful self-tests')).toBeTruthy()
    expect(screen.getByText('Payout address set')).toBeTruthy()
    expect(screen.getByText('Price set')).toBeTruthy()

    const goLive = screen.getByText('Publish on-chain').closest('button') as HTMLButtonElement
    expect(goLive.disabled).toBe(false)
    fireEvent.click(goLive)
    expect(state.push).toHaveBeenCalledWith('/studio/basics?fromSandbox=-12')
  })

  it('未配置 LLM Key → 预检警告 + 上线前二次确认', async () => {
    state.preflight = {
      ok: true,
      status: 200,
      body: {
        ready: true,
        checks: READY_CHECKS,
        warnings: [{ key: 'llm_key', detail: 'missing' }],
      },
    }
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Launch checklist'))
    expect(await screen.findByText(/No default LLM key/)).toBeTruthy()

    const goLive = screen.getByText('Publish on-chain').closest('button') as HTMLButtonElement
    fireEvent.click(goLive)
    expect(state.push).not.toHaveBeenCalled()
    expect(await screen.findByText('Publish anyway?')).toBeTruthy()

    fireEvent.click(screen.getByText('Continue anyway'))
    expect(state.push).toHaveBeenCalledWith('/studio/basics?fromSandbox=-12')
  })

  it('预检未全绿 → 上线按钮禁用', async () => {
    state.preflight = {
      ok: true,
      status: 200,
      body: {
        ready: false,
        checks: [
          { key: 'probe', ok: true, detail: '2 tools' },
          { key: 'self_tests', ok: false, detail: '1 / 3' },
        ],
      },
    }
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Launch checklist'))

    expect(await screen.findByText('3 successful self-tests')).toBeTruthy()
    const goLive = screen.getByText('Publish on-chain').closest('button') as HTMLButtonElement
    expect(goLive.disabled).toBe(true)
  })

  it('保存收款地址与按次价 → PATCH 带上 payoutAddress / priceUsdCents', async () => {
    const { gatewayFetchAuthed } = await import('@/lib/gateway')
    vi.mocked(gatewayFetchAuthed).mockClear()
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Launch checklist'))
    await screen.findByText('Endpoint probe passing')

    fireEvent.change(screen.getByLabelText('Payout address (USDC)'), {
      target: { value: '0x1111111111111111111111111111111111111111' },
    })
    fireEvent.change(screen.getByLabelText('Per-call price (USD)'), { target: { value: '0.12' } })
    fireEvent.click(screen.getByText('Save'))

    await waitFor(() => {
      const patches = vi.mocked(gatewayFetchAuthed).mock.calls.filter(([, init]) => init?.method === 'PATCH')
      expect(patches).toHaveLength(1)
      expect(patches[0][0]).toBe('/api/v1/sandbox/agents/-12')
      expect(patches[0][1]?.body).toEqual({
        payoutAddress: '0x1111111111111111111111111111111111111111',
        priceUsdCents: 12,
      })
    })
  })

  it('调用流水：未上线只显示试用自测', async () => {
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Call history'))

    expect(await screen.findByText('Trial calls (sandbox)')).toBeTruthy()
    expect(screen.getByText(/tools\/call · get_weather/)).toBeTruthy()
    expect(screen.getByText('42ms')).toBeTruthy()
    // 未上线：付费区只给提示，不渲染任何金额/txHash。
    expect(screen.getByText('Real charges and txHash appear here after publishing.')).toBeTruthy()
  })

  it('调用流水：可展开入参/出参', async () => {
    state.flows.body.trial = [
      {
        id: 2,
        method: 'tools/call',
        tool: 'get_weather',
        ok: true,
        latencyMs: 18,
        errorCode: null,
        request: '{"city":"Shanghai"}',
        response: '{"result":{"temp":21}}',
        createdAt: '2026-11-06T10:00:00Z',
      },
    ]
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Call history'))
    fireEvent.click(await screen.findByText('Request / response'))

    expect(await screen.findByText('Request')).toBeTruthy()
    expect(screen.getByText('Response')).toBeTruthy()
    expect(screen.getByText(/"city": "Shanghai"/)).toBeTruthy()
    expect(screen.getByText(/"temp": 21/)).toBeTruthy()
  })

  it('调用流水：上线后显示金额与 txHash 浏览器链接', async () => {
    state.agents[0].supersededBy = 42
    state.flows.body = {
      sandboxId: -12,
      publishedAgentId: 42,
      trial: [],
      paid: [
        {
          id: 5,
          payer: '0xAbC0000000000000000000000000000000000001',
          amountWei: '120000',
          token: '0x55d398326f99059ff775485246999027b3197955',
          rail: 'sessionKey',
          refId: 'task:9',
          priceUsdCents: 12,
          chain: 'bsc',
          txHash: '0xdeadbeefdeadbeef',
          userOpHash: '0xop',
          createdAt: '2026-11-06T11:00:00Z',
        },
      ],
    }
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Call history'))

    expect(await screen.findByText('$0.12')).toBeTruthy()
    const link = screen.getByRole('link', { name: '0xdeadbe…beef' })
    expect(link.getAttribute('href')).toBe('https://bscscan.com/tx/0xdeadbeefdeadbeef')
  })

  it('试用链接：展示链接与已用次数，创建后追加新链接', async () => {
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Trial links'))

    expect(await screen.findByText(TRIAL_LINK_ROW.url)).toBeTruthy()
    expect(screen.getByText('3 / 20 calls used')).toBeTruthy()

    fireEvent.click(screen.getByText('Create link'))
    expect(await screen.findByText(NEW_TRIAL_LINK.url)).toBeTruthy()
  })

  it('试用链接：撤销后标记为 Revoked', async () => {
    const { gatewayFetchAuthed } = await import('@/lib/gateway')
    render(<SandboxPage />)

    fireEvent.click(await screen.findByText('Trial links'))
    await screen.findByText('3 / 20 calls used')

    fireEvent.click(screen.getByText('Revoke'))

    expect(await screen.findByText('Revoked')).toBeTruthy()
    const deletes = vi.mocked(gatewayFetchAuthed).mock.calls.filter(([, init]) => init?.method === 'DELETE')
    expect(deletes.at(-1)?.[0]).toBe('/api/v1/sandbox/agents/-12/trial-links/7')
  })
})
