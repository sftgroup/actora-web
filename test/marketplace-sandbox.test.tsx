// ---------------------------------------------------------------------------
// Actora — Marketplace Sandbox 分区（D1）前端单测
// ---------------------------------------------------------------------------
// 口径：沙盒走独立 `?source=sandbox` 分支，映射时保留 `source='sandbox'`
// （不再冒充 `chain`），且不与主目录列表混在一起（因此不进搜索/排名）。
// ---------------------------------------------------------------------------
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { mapAgent, useSandboxRegistry } from '@/hooks/aimarket/useAgentRegistry'

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

function jsonRes(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

describe('Marketplace Sandbox 分区（D1）', () => {
  it('mapAgent 保留沙盒来源，不再冒充 chain', () => {
    const info = mapAgent({
      id: -7,
      chain: 'sandbox',
      owner: '0x',
      name: 'Draft Agent',
      description: 'd',
      tags: [],
      capabilities: [],
      source: 'sandbox',
    })

    expect(info.source).toBe('sandbox')
  })

  it('useSandboxRegistry 只请求 source=sandbox 分区', async () => {
    fetchMock.mockResolvedValue(
      jsonRes({
        agents: [
          {
            id: -7,
            chain: 'sandbox',
            owner: '0x',
            name: 'Draft Agent',
            description: 'd',
            tags: ['draft'],
            capabilities: [],
            source: 'sandbox',
          },
        ],
        total: 1,
      }),
    )

    const { result } = renderHook(() => useSandboxRegistry(6), { wrapper })

    await waitFor(() => expect(result.current.data?.agents).toHaveLength(1))
    expect(result.current.data?.agents[0].source).toBe('sandbox')
    expect(result.current.data?.total).toBe(1)

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/v1/agents?')
    expect(url).toContain('source=sandbox')
    expect(url).toContain('pageSize=6')
  })
})
