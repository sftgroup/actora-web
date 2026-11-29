// Tenants Tab (split from app/admin/page.tsx, R7)
'use client'

import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { GATEWAY } from './shared'

export default function TenantsTab({ headers }: { headers: Record<string, string> }) {
  const { t } = useTranslation()
  const [data, setData] = useState<any>({ tenants: [], total: 0 })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)

  // 组件内局部函数 fetch（遮蔽全局 fetch），内部显式用 globalThis.fetch 发请求；用 useCallback 稳定引用
  const fetch = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const r = await (await globalThis.fetch(`${GATEWAY}/api/v1/admin/tenants?page=${p}&limit=15`, { headers })).json()
      setData(r)
    } catch (e) { /* */ }
    finally { setLoading(false) }
  }, [headers])
  useEffect(() => { fetch(page) }, [fetch, page])

  const updateTenant = async (
    id: string,
    plan_slug?: string,
    status?: string,
    allow_parallel_tasks?: boolean | null,
    x402_settlements_override?: number | null,
  ) => {
    await globalThis.fetch(`${GATEWAY}/api/v1/admin/tenants/${id}`, {
      method: 'PATCH', headers,
      body: JSON.stringify({ plan_slug, status, allow_parallel_tasks, x402_settlements_override })
    })
    fetch(page)
  }

  return (
    <div>
      <div className="text-sm text-text-muted mb-3">{t('adminTenants.totalTenants', { count: data.total })}</div>
      {loading ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : (
        <div className="space-y-2">
          {data.tenants.map((tn: any) => (
            <div key={tn.id} className="glass-card p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-mono text-text-muted">{tn.wallet_address?.substring(0, 12)}...{tn.wallet_address?.substring(38)}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${tn.plan_slug === 'enterprise' ? 'bg-accent-purple/10 text-accent-purple' : tn.plan_slug === 'pro' ? 'bg-accent-cyan/10 text-accent-cyan' : 'bg-white/5 text-text-muted'}`}>{tn.plan_name}</span>
                    <span className={`text-xs ${tn.status === 'active' ? 'text-green-400' : 'text-red-400'}`}>{tn.status}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-xs text-text-muted">{tn.quota_used}/{tn.quota_daily} {t('adminTenants.tokensUnit')}</div>
                  {tn.x402_included != null && (
                    <div className="text-xs text-text-muted">
                      {t('adminTenants.x402Quota', { used: tn.x402_used ?? 0, included: tn.x402_included })}
                    </div>
                  )}
                  {/* x402 月度结算额度覆盖：留空 = 继承套餐 */}
                  <input
                    type="number"
                    min={0}
                    defaultValue={tn.x402_settlements_override ?? ''}
                    placeholder={tn.x402_included != null ? String(tn.x402_included) : t('adminTenants.x402OverridePlaceholder')}
                    title={t('adminTenants.x402OverrideTitle')}
                    onBlur={e => {
                      const raw = e.target.value.trim()
                      const next = raw === '' ? null : Number(raw)
                      if (next !== null && (!Number.isInteger(next) || next < 0)) return
                      if (next === (tn.x402_settlements_override ?? null)) return
                      updateTenant(tn.id, undefined, undefined, undefined, next)
                    }}
                    className="w-20 text-xs px-2 py-1 bg-white/5 border border-white/5 rounded focus:outline-none"
                  />
                  <select onChange={e => updateTenant(tn.id, e.target.value)} defaultValue={tn.plan_slug}
                    className="text-xs px-2 py-1 bg-white/5 border border-white/5 rounded focus:outline-none">
                    <option value="free">{t('adminTenants.planFree')}</option>
                    <option value="pro">{t('adminTenants.planPro')}</option>
                    <option value="enterprise">{t('adminTenants.planEnterprise')}</option>
                  </select>
                  {/* P9: tenant-level override for parallel tasks / sub-agents */}
                  <select
                    value={tn.allow_parallel_tasks == null ? 'inherit' : (tn.allow_parallel_tasks ? 'allow' : 'block')}
                    onChange={e => updateTenant(tn.id, undefined, undefined,
                      e.target.value === 'inherit' ? null : e.target.value === 'allow')}
                    title={t('adminTenants.parallelOverride')}
                    className="text-xs px-2 py-1 bg-white/5 border border-white/5 rounded focus:outline-none">
                    <option value="inherit">{t('adminTenants.parallelInherit')}</option>
                    <option value="allow">{t('adminTenants.parallelAllow')}</option>
                    <option value="block">{t('adminTenants.parallelBlock')}</option>
                  </select>
                  {tn.status === 'active' ? (
                    <button onClick={() => updateTenant(tn.id, undefined, 'suspended')} className="text-xs text-red-400/60 hover:text-red-400">{t('adminTenants.suspend')}</button>
                  ) : (
                    <button onClick={() => updateTenant(tn.id, undefined, 'active')} className="text-xs text-green-400/60 hover:text-green-400">{t('adminTenants.activate')}</button>
                  )}
                </div>
              </div>
            </div>
          ))}
          <div className="flex justify-center gap-2 pt-4">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-xs px-3 py-1 disabled:opacity-30">{t('adminTenants.prev')}</button>
            <span className="text-sm text-text-muted self-center">{t('adminTenants.page', { page })}</span>
            <button onClick={() => setPage(p => p + 1)} disabled={data.tenants.length < 15} className="btn-secondary text-xs px-3 py-1 disabled:opacity-30">{t('adminTenants.next')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
