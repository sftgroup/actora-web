// wagmi 首屏状态解析单测：cookie → initialState 的契约（见 lib/wagmi/initial-state.ts）。
// 关键约束：返回值永远不是 undefined（config 是服务端单例，缺省会串请求状态），
// 且被截断 / 串改的 cookie 不能让 SSR 抛错。
import { describe, it, expect } from 'vitest'
import { resolveInitialState } from '@/lib/wagmi/initial-state'
import { DEFAULT_CHAIN } from '@/lib/wagmi/config'

const disconnected = (s: ReturnType<typeof resolveInitialState>) => {
  expect(s.chainId).toBe(DEFAULT_CHAIN.id)
  expect(s.status).toBe('disconnected')
  expect(s.current).toBeNull()
  expect(s.connections).toBeInstanceOf(Map)
  expect(s.connections.size).toBe(0)
}

describe('resolveInitialState', () => {
  it('无 cookie（undefined / null / 空串）→ 未连接 + 默认链', () => {
    disconnected(resolveInitialState(undefined))
    disconnected(resolveInitialState(null))
    disconnected(resolveInitialState(''))
  })

  it('只有无关 cookie → 同样回退默认态', () => {
    disconnected(resolveInitialState('_ga=GA1.1.123; theme=dark'))
  })

  it('合法 wagmi.store → 还原链与连接态', () => {
    const connection = {
      accounts: ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'],
      chainId: 1,
      connector: { id: 'injected', name: 'Injected', type: 'injected', uid: 'uid-1' },
    }
    const value = JSON.stringify({
      state: {
        chainId: 1,
        connections: { __type: 'Map', value: [['uid-1', connection]] },
        current: 'uid-1',
        status: 'connected',
      },
      version: 1,
    })
    const state = resolveInitialState(`wagmi.store=${value}`)
    expect(state.chainId).toBe(1)
    expect(state.current).toBe('uid-1')
    expect(state.connections).toBeInstanceOf(Map)
    expect(state.connections.get('uid-1')?.accounts).toEqual(connection.accounts)
  })

  it('被截断的 wagmi.store → 不抛错，降级为默认态', () => {
    expect(() => resolveInitialState('wagmi.store={"state":{"chainId":1,"conn')).not.toThrow()
    disconnected(resolveInitialState('wagmi.store={"state":{"chainId":1,"conn'))
  })
})
