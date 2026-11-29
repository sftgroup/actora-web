// app/marketplace/page.tsx — Glassmorphism Dark
'use client'

import { AppLayout } from '@/components/layout/AppLayout'
import { useAgentRegistry, useSandboxRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useAgentSearch } from '@/hooks/aimarket/useAgentSearch'
import { useAgentRatings } from '@/hooks/aimarket/useAgentRatings'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Brain, Search, Tag, ArrowRight, Star, X, ChevronDown, Check, ChevronLeft, ChevronRight, Wrench, FlaskConical } from 'lucide-react'
import Link from 'next/link'
import { formatUnits } from 'viem'
import { PUBLIC_CHAINS, DEFAULT_CHAIN_KEY, NATIVE_SYMBOL } from '@/lib/contract-addresses'

// 链过滤/显示名：过滤项只列市场链（PUBLIC_CHAINS）；
// 显示名走 i18n，键与链 key 一一对应（三语键结构一致）。
// 中心化 Agent（负 ID）不属于任何公开链，但同样在市场分发，因此单列一个筛选项。
const CENTRAL_CHAIN = 'central'

const CHAIN_LABEL_KEYS: Record<string, string> = {
  bsc: 'marketplace.chainBsc',
  ethereum: 'marketplace.chainEthereum',
  base: 'marketplace.chainBase',
}

/**
 * 卡片价格语义（088）：计费方式与金额**都**来自上架记录，避免出现
 * 「Pay-per-use」+「Free」并存的矛盾（此前徽标默认按次、页脚按金额有无判免费）。
 * 没有上架记录 → 不显示徽标，页脚显示「—」：未定价不等于免费。
 */
function cardPricing(agent: { chain: string; metadata?: { pricing?: { type: string; amount: string; currency?: string; usdCents?: number } } }) {
  const pricing = agent.metadata?.pricing
  if (!pricing) return { type: null as string | null, amount: null as string | null }
  // 082：按次价以美元美分为权威值，结算资产固定 USDC（不再按原生币 18 位换算）。
  const amount = typeof pricing.usdCents === 'number' && pricing.usdCents > 0
    ? `$${(pricing.usdCents / 100).toFixed(2)} USDC`
    : pricing.amount
      ? `${formatUnits(BigInt(pricing.amount), 18)} ${NATIVE_SYMBOL[agent.chain] || NATIVE_SYMBOL[DEFAULT_CHAIN_KEY]}`
      : null
  return { type: pricing.type, amount }
}

export default function MarketplacePage() {
  const { t } = useTranslation()
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 12
  const [chainFilter, setChainFilter] = useState('all')

  const { agents, isLoading, totalAgents, loadedCount, refetch } = useAgentRegistry(
    pageSize,
    currentPage,
    chainFilter === 'all' ? '' : chainFilter,
    'reputation',
  )

  // Sandbox 是独立分区（D1）：不并入 agents，因此不参与搜索 / 排序 / 排名。
  const { data: sandboxData } = useSandboxRegistry(6)
  const sandboxAgents = sandboxData?.agents ?? []

  const { filteredAgents, availableTags, filters, setQuery, setTags, setSortBy, resetFilters, hasActiveFilters } = useAgentSearch(agents)
  const { ratings } = useAgentRatings(
    filteredAgents.map(a => ({ id: a.id, chain: a.chain, source: a.source })),
  )
  const totalPages = Math.max(1, Math.ceil(totalAgents / pageSize))

  const [searchText, setSearchText] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagMenuOpen, setTagMenuOpen] = useState(false)
  const tagMenuRef = useRef<HTMLDivElement>(null)

  // 点击外部关闭 Tag 下拉菜单
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (tagMenuRef.current && !tagMenuRef.current.contains(e.target as Node)) setTagMenuOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  const CATEGORY_LABELS: Record<string, string> = {
    operations: 'marketplace.catOperations', 'customer-service': 'marketplace.catCustomerService', sales: 'marketplace.catSales',
    'personal-assistant': 'marketplace.catPersonalAssistant', coding: 'marketplace.catCoding', 'server-monitoring': 'marketplace.catServerMonitoring',
    airdrop: 'marketplace.catAirdrop', 'quant-trading': 'marketplace.catQuantTrading', 'data-analysis': 'marketplace.catDataAnalysis',
    content: 'marketplace.catContent', security: 'marketplace.catSecurity', finance: 'marketplace.catFinance', other: 'marketplace.catOther',
  }

  const handleSearch = (v: string) => { setSearchText(v); setQuery(v) }
  const toggleTag = (tag: string) => {
    const next = selectedTags.includes(tag) ? selectedTags.filter(t => t !== tag) : [...selectedTags, tag]
    setSelectedTags(next); setTags(next)
  }
  const handleReset = () => {
    setSearchText('')
    setSelectedTags([])
    resetFilters()
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-8">
        {/* Hero */}
        <div className="text-center py-8">
          <div className="flex items-center justify-center gap-4 mb-4">
            <Link href="/marketplace/skills"
              className="btn-secondary text-sm flex items-center gap-2">
              <Wrench className="w-4 h-4" /> {t('marketplace.skillsMarketplace')}
            </Link>
          </div>
          <h1 className="heading-lg mb-3">{t('marketplace.title')} <span className="gradient-text">{t('marketplace.titleHighlight')}</span></h1>
          <p className="body text-text-secondary max-w-lg mx-auto">
            {t('marketplace.desc')}
          </p>
        </div>

        {/* Search + Tag dropdown + Sort */}
        <div className="flex flex-wrap items-stretch justify-center gap-3 max-w-2xl mx-auto">
          {/* 搜索框 */}
          <div className="relative flex-1 min-w-[260px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
            <input
              type="text" value={searchText} onChange={e => handleSearch(e.target.value)}
              placeholder={t('common.search')}
              className="w-full pl-12 pr-4 py-3.5 bg-white/5 border border-white/5 rounded-2xl text-sm focus:outline-none focus:border-accent-purple/40 focus:bg-white/8 transition-all placeholder:text-text-muted"
            />
          </div>

          {/* Tag 下拉菜单（搜索框右侧） */}
          <div className="relative" ref={tagMenuRef}>
            <button
              onClick={() => setTagMenuOpen(v => !v)}
              className={`flex items-center gap-2 h-full px-4 py-3.5 bg-white/5 border rounded-2xl text-sm transition-all ${
                tagMenuOpen || selectedTags.length > 0 ? 'border-accent-purple/40 bg-white/8' : 'border-white/5'
              }`}
            >
              <Tag className="w-4 h-4 text-text-muted" />
              <span className="text-text-secondary whitespace-nowrap">
                {selectedTags.length > 0 ? t('marketplace.tagsSelected', { count: selectedTags.length }) : t('marketplace.tags')}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-text-muted transition-transform ${tagMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {tagMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-56 max-h-72 overflow-y-auto py-1 bg-bg-elevated border border-white/10 rounded-xl shadow-xl z-50">
                {availableTags.length > 0 ? (
                  availableTags.map(tag => {
                    const active = selectedTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        onClick={() => toggleTag(tag)}
                        className="w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-white/5 transition-colors"
                      >
                        <span className={active ? 'text-accent-purple font-medium' : 'text-text-secondary'}>{tag}</span>
                        {active && <Check className="w-3.5 h-3.5 text-accent-purple" />}
                      </button>
                    )
                  })
                ) : (
                  <p className="text-center text-xs text-text-muted py-3">{t('marketplace.noMatchingTags')}</p>
                )}
                {hasActiveFilters && (
                  <button
                    onClick={() => { handleReset(); setTagMenuOpen(false) }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400/80 hover:text-red-400 hover:bg-red-500/5 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" /> {t('common.clear')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 链过滤（全部 + PUBLIC_CHAINS + 中心化） */}
          <div className="flex flex-wrap items-center justify-center gap-1 p-1 max-w-full bg-white/5 border border-white/5 rounded-2xl">
            {(['all', ...PUBLIC_CHAINS, CENTRAL_CHAIN] as const).map(c => (
              <button
                key={c}
                onClick={() => { setChainFilter(c); setCurrentPage(1) }}
                className={`px-2.5 sm:px-3 py-2 text-xs rounded-xl transition-all whitespace-nowrap ${
                  chainFilter === c ? 'bg-accent-purple/20 text-accent-purple font-medium' : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {c === 'all' ? t('marketplace.allChains') : t(CHAIN_LABEL_KEYS[c] ?? 'marketplace.central')}
              </button>
            ))}
          </div>

          {/* 排序 */}
          <div className="flex items-center">
            <label className="flex items-center gap-2 text-xs text-text-muted">
              <span className="hidden sm:inline">{t('marketplace.sortBy')}</span>
              <select
                value={filters.sortBy}
                onChange={e => setSortBy(e.target.value as 'newest' | 'oldest' | 'name' | 'name_desc')}
                className="bg-white/5 border border-white/10 rounded-2xl text-sm text-text-secondary px-3 py-3.5 focus:outline-none focus:border-accent-purple/40 cursor-pointer">
                <option value="newest">{t('marketplace.sortNewest')}</option>
                <option value="oldest">{t('marketplace.sortOldest')}</option>
                <option value="name">{t('marketplace.sortNameAsc')}</option>
                <option value="name_desc">{t('marketplace.sortNameDesc')}</option>
              </select>
            </label>
          </div>
        </div>

        {/* Agent grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1,2,3,4,5,6].map(i => (
              <div key={i} className="glass-card p-6 animate-pulse">
                <div className="w-12 h-12 rounded-xl bg-white/5 mb-4" />
                <div className="h-5 w-2/3 bg-white/5 rounded mb-2" />
                <div className="h-4 w-full bg-white/5 rounded mb-3" />
                <div className="flex gap-2 mb-4">
                  <div className="h-5 w-16 bg-white/5 rounded-full" />
                  <div className="h-5 w-12 bg-white/5 rounded-full" />
                </div>
                <div className="flex justify-between"><div className="h-4 w-20 bg-white/5 rounded" /><div className="h-4 w-16 bg-white/5 rounded" /></div>
              </div>
            ))}
          </div>
        ) : filteredAgents.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-16 h-16 rounded-2xl bg-accent-purple/10 flex items-center justify-center mx-auto mb-4"><Brain className="w-8 h-8 text-accent-purple/30" /></div>
            <h3 className="font-semibold mb-1">{t('common.noAgents')}</h3>
            <p className="body text-text-muted">{hasActiveFilters ? t('common.noAgentsFilterHint') : t('common.noAgentsHint')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAgents.map(agent => {
              const pricing = cardPricing(agent)
              return (
              <Link key={`${agent.chain}-${agent.id}`} href={`/marketplace/agent/${agent.id}?chain=${agent.chain}`}
                className="glass-card glass-card-hover p-6 group block">
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-accent-purple/20 to-accent-cyan/10 border border-white/5 flex items-center justify-center">
                    <Brain className="w-6 h-6 text-accent-purple" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {agent.chain === 'bsc' && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-400/10 text-yellow-400">BSC</span>
                    )}
                    {agent.source === 'central' && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{t('marketplace.central')}</span>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-white/8 text-text-secondary">
                      {t(CATEGORY_LABELS[agent.metadata?.category || 'other'] || agent.metadata?.category || 'marketplace.catOther')}
                    </span>
                    {pricing.type && (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        pricing.type === 'subscription' ? 'bg-accent-cyan/10 text-accent-cyan' : 'bg-accent-purple/10 text-accent-purple'
                      }`}>
                        {pricing.type === 'subscription' ? t('common.subscription') : t('common.payPerUse')}
                      </span>
                    )}
                  </div>
                </div>
                <h3 className="font-semibold mb-1.5 group-hover:text-accent-purple transition-colors truncate">
                  {agent.metadata?.name || `Agent #${agent.id}`}
                </h3>
                <p className="text-sm text-text-secondary line-clamp-2 mb-4 min-h-[40px]">
                  {agent.metadata?.description || t('marketplace.noDescription')}
                </p>
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {(agent.metadata?.tags || []).slice(0, 4).map((t: string) => (
                    <span key={t} className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-text-muted">{t}</span>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs text-text-muted pt-3 border-t border-white/5">
                  <span className="flex items-center gap-2">
                    <span className="flex items-center gap-1"><Star className="w-3 h-3 text-yellow-400/70" /> {ratings[agent.id]?.rating ?? '—'}</span>
                    {/* 声誉徽章：付费调用成功率（付款后执行失败也计入，不补偿只降权） */}
                    {agent.reputation && agent.reputation.state !== 'unobserved' && agent.reputation.successRate !== null && (
                      <span
                        title={t('passport.successRate')}
                        className={`px-2 py-0.5 rounded-full ${
                          agent.reputation.state === 'verified'
                            ? 'bg-green-400/10 text-green-400'
                            : 'bg-yellow-400/10 text-yellow-400'
                        }`}
                      >
                        {(agent.reputation.successRate * 100).toFixed(0)}%
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    {pricing.amount ?? '—'}
                    <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                </div>
              </Link>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        {totalAgents > 0 && !isLoading && (
          <div className="flex items-center justify-center gap-4 pt-2">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="btn-secondary text-sm px-4 py-2 flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed">
              <ChevronLeft className="w-4 h-4" /> {t('marketplace.previousPage')}
            </button>
            <span className="text-xs text-text-muted">
              {t('marketplace.pageInfo', { current: currentPage, total: totalPages })}
              <span className="mx-1.5 text-white/15">·</span>
              {t('marketplace.totalCount', { count: totalAgents })}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="btn-secondary text-sm px-4 py-2 flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed">
              {t('marketplace.nextPage')} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* Sandbox 分区（D1）：未上链，独立展示，不进主目录搜索与排名 */}
        {sandboxAgents.length > 0 && (
          <section className="space-y-4 pt-6 border-t border-white/5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-accent-cyan" />
                  {t('marketplace.sandboxSection')}
                </h2>
                <p className="text-xs text-text-muted mt-1">{t('marketplace.sandboxSectionHint')}</p>
              </div>
              <Link href="/sandbox" className="text-xs text-accent-purple hover:underline flex items-center gap-1">
                {t('marketplace.sandboxManage')} <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sandboxAgents.map(agent => (
                <Link key={`sandbox-${agent.id}`} href="/sandbox" className="glass-card glass-card-hover p-5 group block">
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-accent-cyan/10 border border-white/5 flex items-center justify-center">
                      <FlaskConical className="w-5 h-5 text-accent-cyan" />
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">
                      {t('marketplace.sandboxBadge')}
                    </span>
                  </div>
                  <h3 className="font-medium mb-1 truncate group-hover:text-accent-purple transition-colors">
                    {agent.metadata?.name || `Agent #${agent.id}`}
                  </h3>
                  <p className="text-sm text-text-secondary line-clamp-2 mb-3 min-h-[40px]">
                    {agent.metadata?.description || t('marketplace.noDescription')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(agent.metadata?.tags || []).slice(0, 4).map((tag: string) => (
                      <span key={tag} className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-text-muted">{tag}</span>
                    ))}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  )
}
