// ---------------------------------------------------------------------------
// Actora — /user/settings 默认 LLM 密钥标记
// ---------------------------------------------------------------------------
// 覆盖：
//   · 只有 is_default 的 Key 显示「Default」徽标与游客调用徽标；
//   · 非默认 Key 显示「Set default」；
//   · inactive Key 的「Set default」禁用；
//   · 点击后调用 POST /tenant/keys/:id/default 并刷新上下文。
// mock：AppLayout、wagmi useAccount、useGatewayAuth、lib/gateway。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@/lib/i18n'
import SettingsPage from '@/app/user/settings/page'

const state = vi.hoisted(() => ({
  refreshContext: vi.fn(async () => {}),
  ownKeys: [] as any[],
  fetchCalls: [] as { path: string; init?: { method?: string; token?: string } }[],
}))

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('wagmi', () => ({
  useAccount: () => ({ isConnected: true }),
}))

vi.mock('@/hooks/useGatewayAuth', () => ({
  useGatewayAuth: () => ({
    accessToken: 'jwt',
    isLoading: false,
    isAuthenticated: true,
    error: null,
    context: {
      accessToken: 'jwt',
      tenant: { id: 't1', wallet_address: '0xabc', status: 'active' },
      plan: null,
      ownKeys: state.ownKeys,
      usageToday: { total_tokens: 0, total_tool_calls: 0 },
    },
    refreshContext: state.refreshContext,
  }),
}))

// 页面还会读取本次会话新签发的 Key（useAuth）；本用例只测自有 LLM Key 列表。
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ apiKey: null }),
}))

vi.mock('@/lib/gateway', () => ({
  GATEWAY_URL_OPTIONAL: 'http://localhost:3090',
  gatewayFetchAuthed: vi.fn(async (path: string, init?: { method?: string; token?: string }) => {
    state.fetchCalls.push({ path, init })
    if (path === '/api/v1/auth/api-key') {
      return { ok: true, status: 200, json: async () => ({ api_key: 'actora_platform_key_123456' }) }
    }
    return { ok: true, status: 200, json: async () => ({ key: { id: 'k2', is_default: true } }) }
  }),
}))

const KEY_DEFAULT = {
  id: 'k1', provider: 'openai', model: 'gpt-4o', label: '主 Key',
  endpoint: 'https://api.openai.com/v1', is_active: true, is_default: true,
  last_validated: null,
}
const KEY_ACTIVE = {
  id: 'k2', provider: 'deepseek', model: 'deepseek-chat', label: '备用 Key',
  endpoint: 'https://api.deepseek.com/v1', is_active: true, is_default: false,
  last_validated: null,
}
const KEY_INACTIVE = {
  id: 'k3', provider: 'moonshot', model: 'kimi-k2', label: '已停用 Key',
  endpoint: 'https://api.moonshot.cn/v1', is_active: false, is_default: false,
  last_validated: null,
}

beforeEach(() => {
  state.refreshContext.mockClear()
  state.fetchCalls.length = 0
  state.ownKeys = [KEY_DEFAULT, KEY_ACTIVE, KEY_INACTIVE]
})

describe('/user/settings 默认密钥标记', () => {
  it('只有默认 Key 显示 Default 徽标与游客调用标识', () => {
    render(<SettingsPage />)

    // 徽标只出现一次（默认 Key），不会因为其它 active Key 而误显示。
    expect(screen.getAllByText('Default')).toHaveLength(1)
    expect(screen.getAllByText('Used for guest calls')).toHaveLength(1)

    // 默认 Key 不再显示「Set default」，另外两个非默认 Key 各有一个。
    const setDefaultButtons = screen.getAllByText('Set default')
    expect(setDefaultButtons).toHaveLength(2)
  })

  it('inactive Key 的 Set default 按钮禁用', () => {
    render(<SettingsPage />)

    const buttons = screen.getAllByText('Set default')
    // 列表顺序：默认 Key（无按钮）→ 备用 Key（可点）→ 已停用 Key（禁用）。
    expect((buttons[0]!.closest('button') as HTMLButtonElement).disabled).toBe(false)
    expect((buttons[1]!.closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('点击 Set default → POST /tenant/keys/:id/default 并刷新上下文', async () => {
    render(<SettingsPage />)

    fireEvent.click(screen.getAllByText('Set default')[0]!)

    await waitFor(() => {
      expect(state.fetchCalls.some((c) => c.path === '/api/v1/tenant/keys/k2/default')).toBe(true)
    })
    const call = state.fetchCalls.find((c) => c.path === '/api/v1/tenant/keys/k2/default')!
    expect(call.init?.method).toBe('POST')
    expect(call.init?.token).toBe('jwt')
    await waitFor(() => expect(state.refreshContext).toHaveBeenCalled())
  })
})
