// components/studio/context/publish-central.ts — 中心化发布请求、响应解析与错误抛出
import type { TFunction } from 'i18next'
import { gatewayFetchAuthed } from '@/lib/gateway'
import type { AgentForm } from '../types'

/** POST /api/v1/agents/central（owner = JWT 钱包），并建默认周期计划。 */
export async function requestCentralPublish({
  form,
  accessToken,
  t,
}: {
  form: AgentForm
  accessToken: string
  t: TFunction
}): Promise<{ agentId: number }> {
  const priceWei = BigInt(Math.floor(Number(form.price || '0') * 1e18)).toString()
  const res = await gatewayFetchAuthed('/api/v1/agents/central', {
    method: 'POST',
    token: accessToken,
    body: {
      name: form.name,
      description: form.description,
      tags: form.tags,
      capabilities: ['chat', 'mcp'],
      skills: form.skills.map(s => s.name),
      category: form.category || 'other',
    },
  })
  const data = await res.json().catch(() => null) as {
    agent?: { id: number }
    error?: string
    code?: string
    limit?: number
    plan?: string
  } | null
  if (!res.ok || !data?.agent) {
    // T6：托管额度用尽 → 提示升级套餐（而不是展示错误码）。
    if (data?.code === 'AGENT_LIMIT_REACHED') {
      throw new Error(t('studioContext.agentLimitReached', { limit: data.limit ?? 0, plan: data.plan ?? 'free' }))
    }
    throw new Error(data?.error || t('studioContext.centralPublishFailed', { status: res.status }))
  }
  const agentId = data.agent.id
  // 默认周期计划（与链上订阅同一付费通道：x402 周期支付）。
  const planRes = await gatewayFetchAuthed(`/api/v1/agents/central/${agentId}/plans`, {
    method: 'POST',
    token: accessToken,
    body: { priceWei, period: form.planPeriod },
  })
  if (!planRes.ok) {
    const body = await planRes.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error || t('studioContext.planCreateFailed'))
  }
  return { agentId }
}
