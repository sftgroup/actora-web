// ---------------------------------------------------------------------------
// Actora — 护照卡（071）单测
// ---------------------------------------------------------------------------
// 重点验证「三态不是好坏」：
//   · unobserved 时显示「暂无观测」，成功率显示 —，绝不出现 0%；
//   · verified / limited 才展示样本量与成功率；
//   · 端点状态与探活时间透出；
//   · mapAgent 在旧网关（无 spec/endpoints/reputation）下退化为 null / []。
// ---------------------------------------------------------------------------
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@/lib/i18n'
import { AgentPassport } from '@/components/agent/AgentPassport'
import { mapAgent, mapEndpoint, mapReputationBucket, mapSpec } from '@/hooks/aimarket/useAgentRegistry'
import type { AgentEndpointInfo, AgentReputationBucket, AgentSpecInfo } from '@/hooks/aimarket/useAgentRegistry'

const SPEC: AgentSpecInfo = {
  specVersion: '1.0',
  name: 'Swap Agent',
  description: 'd',
  category: 'defi',
  tags: ['defi'],
  capabilities: [],
  skills: [],
  card: {},
  origin: 'declared',
  updatedAt: '2026-10-30T00:00:00.000Z',
}

const ENDPOINT: AgentEndpointInfo = {
  id: 3,
  kind: 'a2a',
  url: 'https://agent.example.com/card',
  protocolVersion: '',
  isPrimary: true,
  status: 'live',
  probeResult: { ok: true },
  probedAt: '2026-10-30T00:00:00.000Z',
  retryAfter: null,
}

const BUCKET: AgentReputationBucket = {
  state: 'verified',
  observationCount: 42,
  receiptCount: 30,
  okCount: 28,
  errorCount: 2,
  settlementCount: 10,
  feedbackCount: 2,
  successRate: 0.9333,
  avgLatencyMs: 850,
  lastActivityAt: '2026-10-30T00:00:00.000Z',
  computedAt: '2026-10-30T00:00:00.000Z',
}

describe('AgentPassport', () => {
  it('unobserved → 显示暂无观测，成功率不显示 0%', () => {
    render(
      <AgentPassport
        chain="bsc"
        agentId={7}
        reputation={{ ...BUCKET, state: 'unobserved', observationCount: 0, receiptCount: 0, successRate: null, avgLatencyMs: null, lastActivityAt: null }}
      />,
    )

    expect(screen.getByText('Unobserved')).toBeTruthy()
    expect(screen.getByText(/Without observations we show no score/)).toBeTruthy()
    expect(screen.queryByText('0.0%')).toBeNull()
    expect(screen.getByText('Observations: 0')).toBeTruthy()
  })

  it('verified → 展示样本量与成功率', () => {
    render(<AgentPassport chain="bsc" agentId={7} spec={SPEC} reputation={BUCKET} />)

    expect(screen.getByText('Verified')).toBeTruthy()
    expect(screen.getByText('Observations: 42')).toBeTruthy()
    expect(screen.getByText('93.3%')).toBeTruthy()
    expect(screen.getByText('850 ms')).toBeTruthy()
    expect(screen.getByText('Declared by developer')).toBeTruthy()
  })

  it('limited → 样本不足文案', () => {
    render(
      <AgentPassport
        chain="bsc"
        agentId={7}
        reputation={{ ...BUCKET, state: 'limited', observationCount: 3 }}
      />,
    )

    expect(screen.getByText('Limited')).toBeTruthy()
    expect(screen.getByText(/sample is too small/)).toBeTruthy()
  })

  it('端点展示 kind / 状态 / 探活时间', () => {
    render(
      <AgentPassport
        chain="bsc"
        agentId={7}
        endpoints={[
          ENDPOINT,
          {
            ...ENDPOINT,
            id: 4,
            kind: 'mcp',
            url: 'https://agent.example.com/mcp',
            status: 'failed',
            isPrimary: false,
            probedAt: null,
          },
        ]}
        reputation={BUCKET}
      />,
    )

    expect(screen.getByText('https://agent.example.com/card')).toBeTruthy()
    expect(screen.getByText('Live')).toBeTruthy()
    expect(screen.getByText('Probe failed')).toBeTruthy()
    expect(screen.getByText('Primary')).toBeTruthy()
    expect(screen.getByText('Never probed')).toBeTruthy()
  })

  it('无端点 / 无 spec → 空态', () => {
    render(<AgentPassport chain="bsc" agentId={7} spec={null} endpoints={[]} reputation={null} />)

    expect(screen.getByText('No callable endpoint has been declared yet.')).toBeTruthy()
    expect(screen.getByText('Not declared')).toBeTruthy()
    expect(screen.getByText('Unobserved')).toBeTruthy()
  })
})

describe('useAgentRegistry 映射（071）', () => {
  it('mapAgent 透出 spec / endpoints / reputation', () => {
    const info = mapAgent({
      id: 7,
      chain: 'bsc',
      owner: '0xowner',
      name: 'Swap Agent',
      description: 'd',
      tags: [],
      capabilities: [],
      spec: {
        specVersion: '1.0',
        name: 'Swap Agent',
        description: 'd',
        category: 'defi',
        tags: ['defi'],
        capabilities: [],
        skills: [],
        card: {},
        origin: 'declared',
        updatedAt: '2026-10-30T00:00:00.000Z',
      },
      endpoints: [
        { id: 3, kind: 'a2a', url: 'https://a.example.com', protocolVersion: '', isPrimary: true, status: 'live', probeResult: { ok: true }, probedAt: null, retryAfter: null },
      ],
      reputation: {
        state: 'limited',
        observationCount: 4,
        receiptCount: 4,
        okCount: 3,
        errorCount: 1,
        settlementCount: 0,
        feedbackCount: 0,
        successRate: 0.75,
        avgLatencyMs: 120,
        lastActivityAt: null,
        computedAt: null,
      },
    })

    expect(info.spec?.origin).toBe('declared')
    expect(info.endpoints).toHaveLength(1)
    expect(info.endpoints?.[0].isPrimary).toBe(true)
    expect(info.reputation?.state).toBe('limited')
    expect(info.reputation?.successRate).toBe(0.75)
  })

  it('旧网关没有新字段 → null / []', () => {
    const info = mapAgent({ id: 1, chain: 'bsc', owner: '0x', name: 'n', description: 'd', tags: [], capabilities: [] })

    expect(info.spec).toBeNull()
    expect(info.endpoints).toEqual([])
    expect(info.reputation).toBeNull()
  })

  it('非法枚举值收敛到安全默认', () => {
    expect(mapEndpoint({ kind: 'mcp', status: 'weird' }).status).toBe('pending')
    expect(mapReputationBucket({ state: 'hacked' })?.state).toBe('unobserved')
    expect(mapSpec(null)).toBeNull()
    expect(mapSpec({ origin: 'x' })?.origin).toBe('derived')
  })
})
