// ---------------------------------------------------------------------------
// ChainPlanPay 拆分后的直接单测
// ---------------------------------------------------------------------------
// 覆盖拆分出的 useOrderResume / useOrderStatus，以及门面
// components/payments/ChainPlanPay 的具名导出未丢失。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useOrderResume } from '@/components/payments/chain-plan/useOrderResume'
import { useOrderStatus } from '@/components/payments/chain-plan/useOrderStatus'
import { rememberOrder, savedOrderKey } from '@/components/payments/chain-plan/storage'
import type { ChainPlanAdapter, ChainPlanOrder } from '@/components/payments/chain-plan/types'
import {
  ChainPlanPay,
  emailPlanAdapter,
  accountPlanAdapter,
  emailPackAdapter,
  accountPackAdapter,
} from '@/components/payments/ChainPlanPay'
import * as Facade from '@/components/payments/ChainPlanPay'

const ORDER: ChainPlanOrder = {
  intentId: 'intent-1',
  chain: 'bsc',
  asset: {
    symbol: 'USDT',
    address: '0x55d398326f99059fF775485246999027B3197955',
    decimals: 18,
    amount: '1000000000000000000',
  },
  payTo: '0x1111111111111111111111111111111111111111',
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
}

type ResumeProps = Parameters<typeof useOrderResume>[0]

function makeResumeProps(overrides: Partial<ResumeProps> = {}): ResumeProps {
  return {
    adapter: { create: vi.fn(), confirm: vi.fn(), get: vi.fn() },
    itemKey: 'plan-1',
    depositFlow: true,
    order: null,
    orderRef: { current: null },
    setChain: vi.fn(),
    setSymbol: vi.fn(),
    setOrder: vi.fn(),
    setNow: vi.fn(),
    setClaimUrl: vi.fn(),
    setPaid: vi.fn(),
    onPaid: vi.fn(),
    resetOrder: vi.fn(),
    ...overrides,
  } as ResumeProps
}

describe('useOrderResume — 本地订单恢复', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('a) 本地有保存订单 + depositFlow → 恢复 chain/symbol/order 并刷新倒计时', async () => {
    const itemKey = 'plan-a'
    rememberOrder(itemKey, ORDER)
    const props = makeResumeProps({ itemKey })
    vi.mocked(props.adapter.get!).mockResolvedValue(ORDER)

    const { result } = renderHook(() => useOrderResume(props))

    await waitFor(() => expect(props.setOrder).toHaveBeenCalledWith(ORDER))
    expect(props.adapter.get).toHaveBeenCalledWith({ intentId: ORDER.intentId })
    expect(props.setChain).toHaveBeenCalledWith('bsc')
    expect(props.setSymbol).toHaveBeenCalledWith('USDT')
    expect(props.setNow).toHaveBeenCalled()
    expect(props.setClaimUrl).not.toHaveBeenCalled()
    expect(props.setPaid).not.toHaveBeenCalled()
    expect(props.onPaid).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.resuming).toBe(false))
  })

  it('b) adapter.get 返回 paid + claimUrl → setClaimUrl / setPaid / onPaid', async () => {
    const itemKey = 'plan-b'
    const claimUrl = 'https://actora.codes/claim/abc'
    rememberOrder(itemKey, ORDER)
    const paidOrder = { ...ORDER, status: 'paid', claimUrl } as unknown as ChainPlanOrder
    const props = makeResumeProps({ itemKey })
    vi.mocked(props.adapter.get!).mockResolvedValue(paidOrder)

    renderHook(() => useOrderResume(props))

    await waitFor(() => expect(props.setOrder).toHaveBeenCalledWith(paidOrder))
    expect(props.setClaimUrl).toHaveBeenCalledWith(claimUrl)
    expect(props.setPaid).toHaveBeenCalledWith(true)
    expect(props.onPaid).toHaveBeenCalledTimes(1)
  })

  it('c) adapter.get reject → 删除 localStorage 中对应 key', async () => {
    const itemKey = 'plan-c'
    rememberOrder(itemKey, ORDER)
    expect(window.localStorage.getItem(savedOrderKey(itemKey))).not.toBeNull()
    const props = makeResumeProps({ itemKey })
    vi.mocked(props.adapter.get!).mockRejectedValue(new Error('404'))

    renderHook(() => useOrderResume(props))

    await waitFor(() => expect(window.localStorage.getItem(savedOrderKey(itemKey))).toBeNull())
    expect(props.setOrder).not.toHaveBeenCalled()
  })

  it('d) itemKey 变化 → 调用 resetOrder', async () => {
    const props = makeResumeProps({ itemKey: 'plan-1' })
    const { rerender } = renderHook((p: ResumeProps) => useOrderResume(p), { initialProps: props })

    // 首次挂载也会执行一次 resetOrder，先清掉再验证「变化时」这一次。
    vi.mocked(props.resetOrder).mockClear()

    rerender({ ...props, itemKey: 'plan-2' })

    await waitFor(() => expect(props.resetOrder).toHaveBeenCalledTimes(1))
    expect(props.adapter.get).not.toHaveBeenCalled()
  })
})

type StatusProps = Parameters<typeof useOrderStatus>[0]

function makeStatusProps(overrides: Partial<StatusProps> = {}): StatusProps {
  return {
    adapter: {
      create: vi.fn(),
      confirm: vi.fn(),
      status: vi.fn(async () => ({ status: 'pending', claimUrl: null })),
    },
    order: ORDER,
    paid: false,
    depositFlow: true,
    onPaid: vi.fn(),
    setClaimUrl: vi.fn(),
    setPaid: vi.fn(),
    ...overrides,
  } as StatusProps
}

/** 让首次轮询（挂载即触发）的 Promise 链完成。 */
async function flushPoll() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('useOrderStatus — 倒计时与轮询', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('a) 每 1 秒推进 now', async () => {
    const props = makeStatusProps()
    const { result } = renderHook(() => useOrderStatus(props))
    const start = result.current.now

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(result.current.now).toBe(start + 1000)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(result.current.now).toBe(start + 3000)
  })

  it('b) 每 5 秒再次轮询 adapter.status（首次挂载立即 poll 一次）', async () => {
    const status = vi.fn(async () => ({ status: 'pending', claimUrl: null as string | null }))
    const props = makeStatusProps({
      adapter: { create: vi.fn(), confirm: vi.fn(), status } as unknown as ChainPlanAdapter,
    })
    renderHook(() => useOrderStatus(props))

    await flushPoll()
    expect(status).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    await flushPoll()
    expect(status).toHaveBeenCalledTimes(2)
    expect(status).toHaveBeenLastCalledWith({ intentId: ORDER.intentId })
  })

  it('c) paid → setClaimUrl / setPaid / onPaid，且此后不再轮询', async () => {
    const claimUrl = 'https://actora.codes/claim/xyz'
    const status = vi.fn(async () => ({ status: 'paid', claimUrl }))
    const props = makeStatusProps({
      adapter: { create: vi.fn(), confirm: vi.fn(), status } as unknown as ChainPlanAdapter,
    })
    const { rerender } = renderHook((p: StatusProps) => useOrderStatus(p), { initialProps: props })

    await flushPoll()
    expect(props.setClaimUrl).toHaveBeenCalledWith(claimUrl)
    expect(props.setPaid).toHaveBeenCalledWith(true)
    expect(props.onPaid).toHaveBeenCalledTimes(1)
    expect(status).toHaveBeenCalledTimes(1)

    // 真实组件在 onPaid/setPaid 后会把 paid 置为 true，这里模拟父级回传。
    await act(async () => {
      rerender({ ...props, paid: true })
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    await flushPoll()
    expect(status).toHaveBeenCalledTimes(1)
  })

  it('d) unmount 后清理定时器，不再调用 adapter.status', async () => {
    const status = vi.fn(async () => ({ status: 'pending', claimUrl: null as string | null }))
    const props = makeStatusProps({
      adapter: { create: vi.fn(), confirm: vi.fn(), status } as unknown as ChainPlanAdapter,
    })
    const { unmount } = renderHook(() => useOrderStatus(props))

    await flushPoll()
    expect(status).toHaveBeenCalledTimes(1)

    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    await flushPoll()
    expect(status).toHaveBeenCalledTimes(1)
  })
})

describe('ChainPlanPay 门面导出', () => {
  it('保留组件与四个 adapter 的具名导出', () => {
    expect(typeof ChainPlanPay).toBe('function')
    expect(typeof emailPlanAdapter).toBe('function')
    expect(typeof accountPlanAdapter).toBe('function')
    expect(typeof emailPackAdapter).toBe('function')
    expect(typeof accountPackAdapter).toBe('function')

    expect(Facade).toHaveProperty('ChainPlanPay')
    expect(Facade).toHaveProperty('emailPlanAdapter')
    expect(Facade).toHaveProperty('accountPlanAdapter')
    expect(Facade).toHaveProperty('emailPackAdapter')
    expect(Facade).toHaveProperty('accountPackAdapter')
  })
})
