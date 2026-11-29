// ---------------------------------------------------------------------------
// Actora — /start 显式身份选择
// ---------------------------------------------------------------------------
// 覆盖：
//   · 发布 Agent / 接入 API 两条路径同时可见，发布链接指向 /sandbox 与 /studio；
//   · 未连接钱包 → 提示连接，不显示生成按钮；
//   · 已连接未登录 → 生成 API Key 按钮触发 partner 签名；
//   · 首次登录 → 一次性展示 API Key + 无套餐提示；
//   · 已有租户 → 不展示新 Key，提示去套餐页 / 设置页。
// mock：Header、WalletConnect、usePartnerGatewayAuth。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import '@/lib/i18n'
import StartPage from '@/app/start/page'

const state = vi.hoisted(() => ({
  isConnected: false,
  isLoading: false,
  error: null as string | null,
  context: null as any,
  authenticate: vi.fn(async () => {}),
  replace: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: state.replace, push: state.replace }),
}))

vi.mock('@/components/layout/Header', () => ({
  Header: () => <div>header</div>,
}))

vi.mock('@/components/wallet/WalletConnect', () => ({
  WalletConnect: () => <button>Connect Wallet</button>,
}))

vi.mock('@/hooks/usePartnerGatewayAuth', () => ({
  usePartnerGatewayAuth: () => ({
    isConnected: state.isConnected,
    isLoading: state.isLoading,
    error: state.error,
    context: state.context,
    authenticate: state.authenticate,
  }),
}))

beforeEach(() => {
  state.isConnected = false
  state.isLoading = false
  state.error = null
  state.context = null
  state.authenticate.mockClear()
  state.replace.mockClear()
})

describe('/start 身份选择', () => {
  it('同时展示发布 Agent 与接入 API 两条路径', () => {
    render(<StartPage />)

    expect(screen.getByText('I want to publish an agent')).toBeTruthy()
    expect(screen.getByText('I want to call the API')).toBeTruthy()

    expect(screen.getByText('Start in sandbox').closest('a')?.getAttribute('href')).toBe('/sandbox')
    expect(screen.getByText('Publish on-chain').closest('a')?.getAttribute('href')).toBe('/studio')
  })

  it('未连接钱包 → 引导连接，不显示生成按钮', () => {
    render(<StartPage />)

    expect(screen.getByText('Connect Wallet')).toBeTruthy()
    expect(screen.queryByText('Generate API key & sign in')).toBeNull()
  })

  it('已连接未登录 → 点击生成触发 partner 签名', () => {
    state.isConnected = true
    render(<StartPage />)

    fireEvent.click(screen.getByText('Generate API key & sign in'))
    expect(state.authenticate).toHaveBeenCalledTimes(1)
  })

  it('首次登录 → 一次性展示 Key、无套餐提示与后续入口', () => {
    state.isConnected = true
    state.context = {
      plan: null,
      apiKey: 'actora_partner_key_abcdef',
      tenant: { id: 't1', wallet_address: '0xabc', status: 'active', kind: 'partner' },
    }
    render(<StartPage />)

    expect(screen.getByText('actora_partner_key_abcdef')).toBeTruthy()
    expect(screen.getByText(/Shown only once/)).toBeTruthy()
    expect(screen.getByText(/No active plan/)).toBeTruthy()
    expect(screen.getByText('I saved the key — view plans').closest('a')?.getAttribute('href')).toBe('/user/billing')
    expect(screen.getByText('View plans').closest('a')?.getAttribute('href')).toBe('/user/billing')
    expect(screen.getByText('Configure default LLM key').closest('a')?.getAttribute('href')).toBe('/user/settings')
  })

  it('已有租户 → 不展示新 Key，提示去套餐页或配 BYOK', () => {
    state.isConnected = true
    state.context = {
      plan: { name: 'Pro', slug: 'pro' },
      apiKey: null,
      tenant: { id: 't1', wallet_address: '0xabc', status: 'active', kind: 'user' },
    }
    render(<StartPage />)

    expect(screen.getByText(/already has a tenant/)).toBeTruthy()
    expect(screen.queryByText(/Shown only once/)).toBeNull()
    // 有套餐时不显示无套餐警告
    expect(screen.queryByText(/No active plan/)).toBeNull()
    expect(state.replace).not.toHaveBeenCalled()
  })

  it('已有租户且无套餐 → 强制跳转套餐页', () => {
    state.isConnected = true
    state.context = {
      plan: null,
      apiKey: null,
      tenant: { id: 't1', wallet_address: '0xabc', status: 'active', kind: 'partner' },
    }
    render(<StartPage />)

    expect(state.replace).toHaveBeenCalledWith('/user/billing')
  })
})
