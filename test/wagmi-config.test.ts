// WalletConnect projectId 防护单测：未配置真实 projectId 时不应注册
// walletConnect 连接器，避免占位值触发 relay 握手失败。
import { afterEach, describe, expect, it, vi } from 'vitest'

const WC_PROJECT_ID_ENV = 'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID'

const loadConnectorIds = async () => {
  vi.resetModules()
  const { config } = await import('@/lib/wagmi/config')
  return config.connectors.map((c) => c.id)
}

describe('wagmi config WalletConnect guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('未设置或为空字符串时不注册 WalletConnect', async () => {
    vi.stubEnv(WC_PROJECT_ID_ENV, undefined)
    expect(await loadConnectorIds()).not.toContain('walletConnect')

    vi.stubEnv(WC_PROJECT_ID_ENV, '')
    expect(await loadConnectorIds()).not.toContain('walletConnect')
  })

  it('为占位值 demo-project-id 时不注册 WalletConnect', async () => {
    vi.stubEnv(WC_PROJECT_ID_ENV, 'demo-project-id')
    expect(await loadConnectorIds()).not.toContain('walletConnect')
  })

  it('为真实 projectId 时注册 WalletConnect', async () => {
    vi.stubEnv(WC_PROJECT_ID_ENV, 'b405f4f15938582260758473465a651b')
    expect(await loadConnectorIds()).toContain('walletConnect')
  })
})
