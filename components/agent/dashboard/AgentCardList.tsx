// components/agent/dashboard/AgentCardList.tsx
// Agent卡片展示 + 技能管理
'use client'

import { Brain, Zap, Server, ExternalLink, Edit, Plus, DollarSign, Coins } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatUnits } from 'viem'
import type { AgentCard, AgentSkill, A2ASkill } from '../hooks/useA2AProtocol'
import { ZERO_ADDRESS } from '../hooks/contract-address'
import { resolvePayTokenMeta } from '@/lib/contract-addresses'

interface AgentCardListProps {
  selectedAgentId: number | null
  isConnected: boolean
  isLoading: boolean
  agentCard: AgentCard | null
  agentSkills: AgentSkill[]
  allSkills: A2ASkill[]
  activeTab: 'cards' | 'skills'
  setActiveTab: (tab: 'cards' | 'skills') => void
  onEditCard: (card: AgentCard) => void
  onConfigureSkill: (skill: A2ASkill) => void
  onEditConfiguredSkill: (skill: AgentSkill) => void
  onCreateNew: () => void
  formatTimestamp: (timestamp: bigint) => string
  copyToClipboard: (text: string) => void
}

export function AgentCardList({
  selectedAgentId, isConnected, isLoading, agentCard, agentSkills,
  allSkills, activeTab, setActiveTab, onEditCard, onConfigureSkill,
  onEditConfiguredSkill, onCreateNew, formatTimestamp, copyToClipboard,
}: AgentCardListProps) {
  const { t } = useTranslation()
  return (
    <>
      {/* 统计信息 */}
      {selectedAgentId && isConnected && (
        <div className="p-6 border-b border-gray-200">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-blue-50 rounded-xl p-6">
              <div className="flex items-center">
                <Brain className="w-8 h-8 text-blue-600 mr-4" />
                <div>
                  <p className="text-sm font-medium text-blue-600">{t('agentCardList.agentSkills')}</p>
                  <p className="text-2xl font-bold text-blue-900">{agentSkills.length}</p>
                </div>
              </div>
            </div>
            <div className="bg-green-50 rounded-xl p-6">
              <div className="flex items-center">
                <Zap className="w-8 h-8 text-green-600 mr-4" />
                <div>
                  <p className="text-sm font-medium text-green-600">{t('agentCardList.systemSkills')}</p>
                  <p className="text-2xl font-bold text-green-900">{allSkills.length}</p>
                </div>
              </div>
            </div>
            <div className="bg-purple-50 rounded-xl p-6">
              <div className="flex items-center">
                <Server className="w-8 h-8 text-purple-600 mr-4" />
                <div>
                  <p className="text-sm font-medium text-purple-600">{t('agentCardList.agentCards')}</p>
                  <p className="text-2xl font-bold text-purple-900">{agentCard ? 1 : 0}</p>
                </div>
              </div>
            </div>
            <div className="bg-orange-50 rounded-xl p-6">
              <div className="flex items-center">
                <ExternalLink className="w-8 h-8 text-orange-600 mr-4" />
                <div>
                  <p className="text-sm font-medium text-orange-600">{t('agentCardList.availableCapabilities')}</p>
                  <p className="text-2xl font-bold text-orange-900">
                    {agentCard ? (agentCard.capabilities?.length || 0) : 0}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 标签页导航 */}
      {selectedAgentId && isConnected && (
        <div className="border-b border-gray-200">
          <nav className="flex space-x-8 px-6" aria-label={t('agentCardList.tabs')}>
            <button
              onClick={() => setActiveTab('cards')}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'cards'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {t('agentCardList.tabCards')}
            </button>
            <button
              onClick={() => setActiveTab('skills')}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'skills'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {t('agentCardList.tabSkills')}
            </button>
          </nav>
        </div>
      )}

      {/* 标签页内容 */}
      {selectedAgentId && isConnected && (
        <div className="p-6">
          {/* ==================== Cards Tab ==================== */}
          {activeTab === 'cards' && (
            <div className="space-y-6">
              <div>
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">{t('agentCardList.serviceCards')}</h3>
                    <p className="text-gray-600 mt-1">{t('agentCardList.serviceCardsDesc')}</p>
                  </div>
                  {agentCard && (
                    <div className="flex gap-2">
                      <button
                        className="flex items-center gap-2 px-4 py-2 text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                        onClick={() => onEditCard(agentCard)} disabled={isLoading}
                      >
                        <Edit className="w-4 h-4" />{t('agentCardList.edit')}
                      </button>
                    </div>
                  )}
                </div>

                {agentCard ? (
                  <div className="bg-gray-50 rounded-xl border-2 border-dashed border-gray-300 p-8">
                    <div className="bg-white rounded-xl border border-gray-200 p-6">
                      <div className="flex justify-between items-start mb-6">
                        <div>
                          <h4 className="text-xl font-bold text-gray-900">{agentCard.name}</h4>
                          <p className="text-gray-600 mt-2 text-lg">{agentCard.description}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                            agentCard.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                          }`}>
                            {agentCard.isActive ? t('agentCardList.active') : t('agentCardList.inactive')}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-6 mb-6">
                        <div className="space-y-4">
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.version')}</span>
                            <p className="text-gray-900 font-mono">{agentCard.version}</p>
                          </div>
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.communicationProtocol')}</span>
                            <p className="text-gray-900">{agentCard.communicationProtocol}</p>
                          </div>
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.cardId')}</span>
                            <p className="text-gray-900 font-mono">#{agentCard.cardId.toString()}</p>
                          </div>
                        </div>
                        <div className="space-y-4">
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.authenticationMethod')}</span>
                            <p className="text-gray-900">{agentCard.authenticationMethod}</p>
                          </div>
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.agentId')}</span>
                            <p className="text-gray-900 font-mono">#{agentCard.agentId.toString()}</p>
                          </div>
                          <div>
                            <span className="text-sm font-medium text-gray-500">{t('agentCardList.createdBy')}</span>
                            <p className="text-gray-900 font-mono text-sm truncate">{agentCard.createdBy}</p>
                          </div>
                        </div>
                      </div>

                      <div className="mb-6">
                        <div className="flex justify-between items-center mb-2">
                          <span className="text-sm font-medium text-gray-500">{t('agentCardList.cardUri')}</span>
                          <button onClick={() => copyToClipboard(agentCard.cardURI)}
                            className="text-blue-600 hover:text-blue-800 text-sm transition-colors">{t('agentCardList.copy')}</button>
                        </div>
                        <p className="text-gray-900 font-mono text-sm bg-gray-50 p-3 rounded-lg break-all">
                          {agentCard.cardURI}
                        </p>
                      </div>

                      {agentCard.capabilities && agentCard.capabilities.length > 0 && (
                        <div className="mb-6">
                          <span className="text-sm font-medium text-gray-500 mb-3 block">{t('agentCardList.capabilities')}</span>
                          <div className="flex flex-wrap gap-2">
                            {agentCard.capabilities.map((capability, index) => (
                              <span key={index} className="px-3 py-2 bg-blue-100 text-blue-800 rounded-lg text-sm font-medium">
                                {capability}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {agentCard.supportedTasks && agentCard.supportedTasks.length > 0 && (
                        <div className="mb-6">
                          <span className="text-sm font-medium text-gray-500 mb-3 block">{t('agentCardList.supportedTasks')}</span>
                          <div className="flex flex-wrap gap-2">
                            {agentCard.supportedTasks.map((task, index) => (
                              <span key={index} className="px-3 py-2 bg-green-100 text-green-800 rounded-lg text-sm font-medium">
                                {task}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="pt-6 border-t border-gray-200">
                        <div className="grid grid-cols-2 gap-4 text-sm text-gray-500">
                          <div><span className="font-medium">{t('agentCardList.createdAt')}:</span><p>{formatTimestamp(agentCard.createdAt)}</p></div>
                          <div><span className="font-medium">{t('agentCardList.updatedAt')}:</span><p>{formatTimestamp(agentCard.updatedAt)}</p></div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-gray-50 rounded-xl border-2 border-dashed border-gray-300 p-12 text-center">
                    <Brain className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('agentCardList.noCards')}</h3>
                    <p className="text-gray-600 mb-6 max-w-md mx-auto">
                      {t('agentCardList.noCardsDesc')}
                    </p>
                    <button onClick={onCreateNew}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium">
                      <Plus className="w-5 h-5" />{t('agentCardList.createFirstCard')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== Skills Tab ==================== */}
          {activeTab === 'skills' && (
            <div className="space-y-8">
              {/* Agent已配置技能 */}
              <div>
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">{t('agentCardList.configuredSkills')}</h3>
                    <p className="text-gray-600 mt-1">{t('agentCardList.configuredSkillsDesc')}</p>
                  </div>
                  <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm font-medium">
                    {t('agentCardList.skillCount', { count: agentSkills.length })}
                  </span>
                </div>

                {agentSkills.length === 0 ? (
                  <div className="bg-gray-50 rounded-xl border-2 border-dashed border-gray-300 p-12 text-center">
                    <Zap className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('agentCardList.noAgentSkills')}</h3>
                    <p className="text-gray-600 mb-6">{t('agentCardList.noAgentSkillsDesc')}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {agentSkills.map((skill) => {
                      const systemSkill = allSkills.find(s => s.skillId === skill.skillId)
                      // A2A 技能注册表固定在 OxaChain（A2A_PROTOCOL_ADDRESS 无多链配置），故链名取
                      // 'oxachain'；计价币按 skill.priceToken 解析（零地址 = 该链原生币 OXA，18 位），
                      // 未识别的地址回退为截断地址，不再一律按 ETH/18 位展示。
                      const priceMeta = resolvePayTokenMeta(skill.priceToken, 'oxachain')
                      const priceSymbol = priceMeta?.symbol ?? `${skill.priceToken.slice(0, 8)}...`
                      return (
                        <div key={skill.skillId.toString()} className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-all duration-300">
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-4">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-semibold text-gray-900 text-lg truncate">
                                {systemSkill ? systemSkill.name : t('agentCardList.skillFallbackName', { id: skill.skillId.toString() })}
                              </h4>
                              {systemSkill && (
                                <p className="text-gray-600 text-sm mt-1 line-clamp-2">{systemSkill.description}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0 self-start sm:self-auto">
                              <button onClick={() => onEditConfiguredSkill(skill)}
                                className="flex items-center gap-1 px-3 py-1.5 text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors text-sm whitespace-nowrap"
                                disabled={isLoading}>
                                <Edit className="w-3 h-3 flex-shrink-0" />{t('agentCardList.edit')}
                              </button>
                              <span className={`px-2 py-1 text-xs rounded-full whitespace-nowrap flex-shrink-0 ${
                                skill.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                              }`}>
                                {skill.isActive ? t('agentCardList.active') : t('agentCardList.inactive')}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <div>
                              <span className="text-sm font-medium text-gray-500">{t('agentCardList.skillEndpoint')}</span>
                              <p className="text-gray-900 text-sm font-mono truncate" title={skill.skillEndpoint}>{skill.skillEndpoint}</p>
                            </div>
                            <div>
                              <span className="text-sm font-medium text-gray-500">{t('agentCardList.version')}</span>
                              <p className="text-gray-900">{skill.version}</p>
                            </div>
                            {skill.price > 0 && (
                              <div className="flex items-center gap-2">
                                <DollarSign className="w-4 h-4 text-green-600 flex-shrink-0" />
                                <div className="min-w-0">
                                  <span className="text-sm font-medium text-gray-500">{t('agentCardList.callPrice')}</span>
                                  <p className="text-gray-900 truncate">
                                    {formatUnits(skill.price, priceMeta?.decimals ?? 18)} {priceSymbol}
                                  </p>
                                </div>
                              </div>
                            )}
                            {skill.priceToken !== ZERO_ADDRESS && (
                              <div className="flex items-center gap-2">
                                <Coins className="w-4 h-4 text-yellow-600 flex-shrink-0" />
                                <div className="min-w-0">
                                  <span className="text-sm font-medium text-gray-500">{t('agentCardList.tokenAddress')}</span>
                                  <p className="text-gray-900 font-mono text-xs truncate">{skill.priceToken}</p>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="mt-4 pt-4 border-t border-gray-200">
                            <div className="text-xs text-gray-500">{t('agentCardList.registeredAt', { time: formatTimestamp(skill.registeredAt) })}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* 系统可用技能 */}
              <div>
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">{t('agentCardList.systemSkillsAvailable')}</h3>
                    <p className="text-gray-600 mt-1">{t('agentCardList.systemSkillsDesc')}</p>
                  </div>
                </div>

                {allSkills.length === 0 ? (
                  <div className="bg-gray-50 rounded-xl border-2 border-dashed border-gray-300 p-12 text-center">
                    <Server className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('agentCardList.noSystemSkills')}</h3>
                    <p className="text-gray-600 mb-6">{t('agentCardList.noSystemSkillsDesc')}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {allSkills.map((skill) => {
                      const isAdded = agentSkills.some(s => s.skillId === skill.skillId)
                      return (
                        <div key={skill.skillId.toString()} className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-all duration-300">
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 mb-4">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-semibold text-gray-900 text-lg truncate">{skill.name}</h4>
                            </div>
                            <span className={`px-2 py-1 text-xs rounded-full whitespace-nowrap flex-shrink-0 self-start sm:self-auto ${
                              skill.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                            }`}>
                              {skill.isActive ? t('agentCardList.available') : t('agentCardList.unavailable')}
                            </span>
                          </div>

                          <p className="text-gray-600 mb-4 text-sm leading-relaxed line-clamp-3">{skill.description}</p>

                          <div className="space-y-3 mb-4">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">{t('agentCardList.inputFormat')}:</span>
                              <span className="text-gray-900 font-mono text-xs truncate ml-2">
                                {skill.inputSchema.length > 20 ? skill.inputSchema.substring(0, 20) + '...' : skill.inputSchema}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">{t('agentCardList.outputFormat')}:</span>
                              <span className="text-gray-900 font-mono text-xs truncate ml-2">
                                {skill.outputSchema.length > 20 ? skill.outputSchema.substring(0, 20) + '...' : skill.outputSchema}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">{t('agentCardList.complexity')}:</span>
                              <span className="text-gray-900">{skill.complexity.toString()}/10</span>
                            </div>
                          </div>

                          {skill.requiredCapabilities.length > 0 && (
                            <div className="mb-4">
                              <p className="text-xs text-gray-600 mb-2">{t('agentCardList.requiredCapabilities')}:</p>
                              <div className="flex flex-wrap gap-1">
                                {skill.requiredCapabilities.map((capability, index) => (
                                  <span key={index} className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs whitespace-nowrap">
                                    {capability}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex justify-between items-center pt-4 border-t border-gray-200">
                            <span className="text-xs text-gray-500 whitespace-nowrap">{t('agentCardList.createdAtWithValue', { time: formatTimestamp(skill.createdAt) })}</span>
                            <button onClick={() => onConfigureSkill(skill)} disabled={isLoading || isAdded}
                              className={`px-4 py-2 rounded text-sm font-medium transition-colors whitespace-nowrap ${
                                isAdded ? 'bg-gray-100 text-gray-500 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700'
                              }`}>
                              {isAdded ? t('agentCardList.configured') : isLoading ? t('agentCardList.configuring') : t('agentCardList.configureEndpoint')}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
