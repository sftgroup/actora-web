// app/marketplace/page.tsx — Glassmorphism Dark
'use client'

import { AppLayout } from '@/components/layout/AppLayout'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useAgentSearch } from '@/hooks/aimarket/useAgentSearch'
import { useAgentRatings } from '@/hooks/aimarket/useAgentRatings'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Brain, Search, Sparkles, Tag, ArrowRight, Star, Filter, X, ChevronLeft, ChevronRight, Wrench } from 'lucide-react'
import Link from 'next/link'

export default function MarketplacePage() {
  const { t } = useTranslation()
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 12

  const { agents, isLoading, totalAgents, loadedCount, refetch } = useAgentRegistry(pageSize, currentPage)
  const { filteredAgents, availableTags, availableCategories, filters, setQuery, setTags, setCategory, setSource, setSortBy, resetFilters, hasActiveFilters, resultStats } = useAgentSearch(agents)
  const { ratings } = useAgentRatings(filteredAgents.map(a => a.id))
  const totalPages = Math.max(1, Math.ceil(totalAgents / pageSize))

  const [searchText, setSearchText] = useState('')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [tagQuery, setTagQuery] = useState('')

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
    setTagQuery('')
    resetFilters()
  }

  // 标签搜索过滤：关键字不区分大小写匹配标签名
  const visibleTags = availableTags.filter(tag => tag.toLowerCase().includes(tagQuery.toLowerCase()))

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

        {/* Search bar */}
        <div className="relative max-w-2xl mx-auto">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
          <input
            type="text" value={searchText} onChange={e => handleSearch(e.target.value)}
            placeholder={t('common.search')}
            className="w-full pl-12 pr-4 py-3.5 bg-white/5 border border-white/5 rounded-2xl text-sm focus:outline-none focus:border-accent-purple/40 focus:bg-white/8 transition-all placeholder:text-text-muted"
          />
        </div>

        {/* Application category tabs */}
        <div className="flex flex-wrap items-center gap-2 justify-center">
          <button onClick={() => setCategory('')}
            className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${!filters.category ? 'bg-accent-purple/20 text-accent-purple border-accent-purple/30' : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary hover:border-white/10'}`}>
            {t('marketplace.allApps')}
          </button>
          {availableCategories.map(cat => (
            <button key={cat} onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${filters.category === cat ? 'bg-accent-purple/20 text-accent-purple border-accent-purple/30' : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary hover:border-white/10'}`}>
              {t(CATEGORY_LABELS[cat] || cat)}
            </button>
          ))}
        </div>

        {/* Publish-source tabs (chain vs centralized) */}
        <div className="flex flex-wrap items-center gap-2 justify-center">
          {([
            { id: 'all' as const, label: t('marketplace.allSources') },
            { id: 'chain' as const, label: t('marketplace.chainPublish') },
            { id: 'central' as const, label: t('marketplace.centralPublish') },
          ]).map(s => (
            <button key={s.id} onClick={() => setSource(s.id)}
              className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${filters.source === s.id ? 'bg-accent-cyan/20 text-accent-cyan border-accent-cyan/30' : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary hover:border-white/10'}`}>
              {s.label}
            </button>
          ))}
        </div>

        {/* Filter tags */}
        {availableTags.length > 0 && (
          <div className="space-y-2">
            {/* 标签搜索输入框 */}
            <div className="relative max-w-xs mx-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" />
              <input
                type="text" value={tagQuery} onChange={e => setTagQuery(e.target.value)}
                placeholder={t('marketplace.searchTags')} aria-label={t('marketplace.searchTags')}
                className="w-full pl-9 pr-8 py-2 bg-white/5 border border-white/5 rounded-full text-xs focus:outline-none focus:border-accent-purple/40 focus:bg-white/8 transition-all placeholder:text-text-muted"
              />
              {tagQuery && (
                <button onClick={() => setTagQuery('')} aria-label={t('marketplace.clearTagSearch')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {/* 标签列表（按关键字过滤 + 全量展示） */}
            {visibleTags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 justify-center">
                {visibleTags.map(tag => (
                  <button key={tag} onClick={() => toggleTag(tag)}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      selectedTags.includes(tag) ? 'bg-accent-purple/15 text-accent-purple border-accent-purple/20' : 'bg-white/3 border-white/5 text-text-muted hover:text-text-secondary hover:border-white/10'
                    }`}>
                    {tag}
                  </button>
                ))}
                {hasActiveFilters && (
                  <button onClick={handleReset} className="px-3 py-1.5 rounded-full text-xs border border-red-400/20 text-red-400/80 hover:text-red-400 transition-colors flex items-center gap-1">
                    <X className="w-3 h-3" /> {t('common.clear')}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-center text-xs text-text-muted">{t('marketplace.noMatchingTags')}</p>
            )}
          </div>
        )}

        {/* Sort */}
        <div className="flex items-center justify-center">
          <label className="flex items-center gap-2 text-xs text-text-muted">
            <span>{t('marketplace.sortBy')}</span>
            <select
              value={filters.sortBy}
              onChange={e => setSortBy(e.target.value as 'newest' | 'oldest' | 'name' | 'name_desc')}
              className="bg-white/5 border border-white/10 rounded-lg text-sm text-text-secondary px-3 py-1.5 focus:outline-none focus:border-accent-purple/40 cursor-pointer">
              <option value="newest">{t('marketplace.sortNewest')}</option>
              <option value="oldest">{t('marketplace.sortOldest')}</option>
              <option value="name">{t('marketplace.sortNameAsc')}</option>
              <option value="name_desc">{t('marketplace.sortNameDesc')}</option>
            </select>
          </label>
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
            {filteredAgents.map(agent => (
              <Link key={agent.id.toString()} href={`/marketplace/agent/${agent.id}`}
                className="glass-card glass-card-hover p-6 group block">
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-accent-purple/20 to-accent-cyan/10 border border-white/5 flex items-center justify-center">
                    <Brain className="w-6 h-6 text-accent-purple" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {agent.source === 'central' && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan">{t('marketplace.central')}</span>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-white/8 text-text-secondary">
                      {t(CATEGORY_LABELS[agent.metadata?.category || 'other'] || agent.metadata?.category || 'marketplace.catOther')}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      agent.metadata?.pricing?.type === 'subscription' ? 'bg-accent-cyan/10 text-accent-cyan' : 'bg-accent-purple/10 text-accent-purple'
                    }`}>
                      {agent.metadata?.pricing?.type === 'subscription' ? t('common.subscription') : t('common.payPerUse')}
                    </span>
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
                  <span className="flex items-center gap-1"><Star className="w-3 h-3 text-yellow-400/70" /> {ratings[agent.id]?.rating ?? '—'}</span>
                  <span className="flex items-center gap-1">
                    {agent.metadata?.pricing?.amount ? `${agent.metadata.pricing.amount} ETH` : t('common.free')}
                    <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                </div>
              </Link>
            ))}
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
      </div>
    </AppLayout>
  )
}
