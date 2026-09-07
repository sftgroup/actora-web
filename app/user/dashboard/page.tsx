// app/user/dashboard/page.tsx — Dashboard with Stats, Agents, Income, A2A tasks
// A2A（链上任务）：对话中 agent 通过 actora_delegate 自动触发；本页提供
// 「创建上链任务」与「查看任务记录」入口（原独立 /a2a 页面已合并至此）。
'use client'

import { useState, useEffect, useCallback } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { useAccount, useWriteContract } from 'wagmi'
import { useUserSubscriptions } from '@/hooks/user/useUserSubscriptions'
import { useAgentRegistry } from '@/hooks/aimarket/useAgentRegistry'
import { useMyAgentIds } from '@/hooks/user/useMyAgentIds'
import {
  Brain, CreditCard, BarChart3, MessageSquare, RefreshCw, AlertCircle,
  CheckCircle, Clock, Settings, Sparkles, TrendingUp, Activity, CalendarClock,
  Loader2, Wallet, Users, Cpu, ChevronDown, Plus, Zap, Info, ArrowRight,
} from 'lucide-react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import {
  publicClient, A2A_REGISTRY, GATEWAY_URL, friendlyError,
} from '@/lib/a2a-utils'
import {
  A2A_CREATE_TASK_ABI, A2A_COMPLETE_TASK_ABI, A2A_TASK_ABI, A2A_USER_TASKS_ABI,
} from '@/abis/A2AProtocol'
import type { A2ATaskDisplay, AgentOption, TaskFilter, GatewayTaskStatus } from '@/lib/a2a-utils'
import { CreateTaskPanel } from '@/components/a2a/CreateTaskPanel'
import { CompleteTaskModal } from '@/components/a2a/CompleteTaskModal'
import { TaskItem } from '@/components/a2a/TaskItem'

const IDENTITY_REGISTRY = process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ADDRESS as `0x${string}`

export default function UserDashboard() {
  const { t } = useTranslation()
  const { address, isConnected } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const [activeTab, setActiveTab] = useState<'active' | 'expired' | 'all'>('active')

  const { subscriptions, isLoading, refetch: refetchSubscriptions } = useUserSubscriptions()
  const { agents: allAgents, isLoading: loadingAgents } = useAgentRegistry(200)
  const { myAgentIds } = useMyAgentIds()
  const [mintedCount, setMintedCount] = useState(0)
  const [loadingOnchain, setLoadingOnchain] = useState(false)

  // My agents (owned + subscribed)
  const myAgents = allAgents.filter(a => myAgentIds.has(a.id))

  // ---- A2A 任务（原 /a2a 页面） ----
  const [a2aOpen, setA2aOpen] = useState(true)
  const [tasks, setTasks] = useState<A2ATaskDisplay[]>([])
  const [loadingTasks, setLoadingTasks] = useState(false)
  const [taskError, setTaskError] = useState<string | null>(null)
  const [contractWarning, setContractWarning] = useState(false)
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [gatewayStatuses, setGatewayStatuses] = useState<Record<number, GatewayTaskStatus>>({})
  const [workerStatus, setWorkerStatus] = useState<{ running: boolean; taskCounts: Record<string, number> } | null>(null)
  const [agents, setAgents] = useState<AgentOption[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createTxHash, setCreateTxHash] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [completeTarget, setCompleteTarget] = useState<number | null>(null)

  // Poll Gateway worker status
  useEffect(() => {
    const pollWorker = () => {
      fetch(`${GATEWAY_URL}/api/v1/a2a/worker-status`)
        .then(r => r.json())
        .then(d => setWorkerStatus(d))
        .catch(() => setWorkerStatus(null))
    }
    pollWorker()
    const interval = setInterval(pollWorker, 30_000)
    return () => clearInterval(interval)
  }, [])

  // Load agents for task creation
  useEffect(() => {
    fetch(`${GATEWAY_URL}/api/v1/agents`)
      .then(r => r.json())
      .then(d => setAgents((d.agents || []).map((a: any) => ({
        id: a.id, name: a.name || `Agent #${a.id}`, description: a.description || '', owner: a.owner || '',
      }))))
      .catch(() => {})
  }, [])

  // Poll Gateway for each active task's processing status
  useEffect(() => {
    if (tasks.length === 0) return
    const activeTasks = tasks.filter(task => task.status <= 2)
    if (activeTasks.length === 0) return

    const pollGateway = async () => {
      const updates: Record<number, GatewayTaskStatus> = {}
      for (const task of activeTasks) {
        try {
          const res = await fetch(`${GATEWAY_URL}/api/v1/a2a/task-result/${task.taskId}`)
          if (res.ok) {
            const data = await res.json()
            updates[task.taskId] = data
          }
        } catch { /* gateway may not have this task */ }
      }
      if (Object.keys(updates).length > 0) {
        setGatewayStatuses(prev => ({ ...prev, ...updates }))
      }
    }
    pollGateway()
    const interval = setInterval(pollGateway, 15_000)
    return () => clearInterval(interval)
  }, [tasks])

  const fetchTasks = useCallback(async () => {
    if (!address) return
    setLoadingTasks(true); setTaskError(null); setContractWarning(false)
    try {
      let taskIds: bigint[] = []
      try {
        taskIds = await publicClient.readContract({
          address: A2A_REGISTRY, abi: [A2A_USER_TASKS_ABI], functionName: 'getUserTasks', args: [address],
        }) as bigint[]
      } catch (e: any) {
        if (e.message?.includes('returned no data') || e.message?.includes('reverted')) {
          setContractWarning(true)
          let consecutiveMisses = 0
          const MAX_MISSES = 8
          for (let id = 1; consecutiveMisses < MAX_MISSES && id <= 200; id++) {
            try {
              const r = await publicClient.readContract({
                address: A2A_REGISTRY, abi: [A2A_TASK_ABI], functionName: 'getTask', args: [BigInt(id)],
              }) as unknown as any[]
              consecutiveMisses = 0
              const asObj = r as any
              if (String(asObj.clientAddress ?? r[6] ?? '').toLowerCase() === address.toLowerCase()) {
                taskIds.push(BigInt(id))
              }
            } catch { consecutiveMisses++ }
          }
        } else { throw e }
      }
      const results: A2ATaskDisplay[] = []
      for (const id of taskIds.slice(-50)) {
        try {
          const r = await publicClient.readContract({
            address: A2A_REGISTRY, abi: [A2A_TASK_ABI], functionName: 'getTask', args: [id],
          }) as any
          results.push({
            taskId: Number(r.taskId), agentId: Number(r.agentId), taskType: r.taskType as string,
            inputData: r.inputData as string, outputData: r.outputData as string, status: Number(r.status),
            clientAddress: r.clientAddress as string, createdAt: Number(r.createdAt), completedAt: Number(r.completedAt),
          })
        } catch { /* skip */ }
      }
      setTasks(results.reverse())
    } catch (e: any) { setTaskError(e.message || t('a2a.loadFailed')) }
    finally { setLoadingTasks(false) }
  }, [address, t])

  useEffect(() => { if (isConnected) fetchTasks() }, [isConnected, fetchTasks])

  const handleCreateTask = async (agent: AgentOption, taskType: string, inputData: string) => {
    if (!address || !agent || !taskType) return
    setCreating(true); setCreateError(null); setCreateTxHash(null)
    try {
      const hash = await writeContractAsync({
        address: A2A_REGISTRY, abi: [A2A_CREATE_TASK_ABI], functionName: 'createTask',
        args: [BigInt(agent.id), taskType, inputData],
      })
      setCreateTxHash(hash)
      await publicClient.waitForTransactionReceipt({ hash })
      setShowCreate(false)
      setTimeout(() => fetchTasks(), 1500)
    } catch (e: any) {
      setCreateError(friendlyError(e, t))
    } finally { setCreating(false) }
  }

  const handleCompleteTask = async (output: string, status: string) => {
    if (completeTarget === null) return
    try {
      await writeContractAsync({
        address: A2A_REGISTRY, abi: [A2A_COMPLETE_TASK_ABI], functionName: 'completeTask',
        args: [BigInt(completeTarget), output, BigInt(status)],
      })
      setCompleteTarget(null)
      fetchTasks()
    } catch (e: any) {
      setCreateError(friendlyError(e, t))
      throw e
    }
  }

  const openComplete = (task: A2ATaskDisplay) => {
    setCompleteTarget(task.taskId); setCreateError(null)
  }

  const filteredTasks = tasks.filter(task => {
    if (filter === 'active') return task.status <= 2
    if (filter === 'completed') return task.status >= 3
    return true
  })

  const isMyTask = (task: A2ATaskDisplay): boolean => !!address && task.clientAddress.toLowerCase() === address.toLowerCase()
  const gwForComplete = completeTarget !== null ? gatewayStatuses[completeTarget] : undefined
  const initialCompleteOutput = gwForComplete?.status === 2 && gwForComplete.output_data ? gwForComplete.output_data : ''

  // Fetch minted agent count from chain
  const fetchOnchainData = useCallback(async () => {
    if (!address) return
    setLoadingOnchain(true)
    try {
      let count = 0
      for (let i = 1; i <= 20; i++) {
        try {
          const owner = await publicClient.readContract({
            address: IDENTITY_REGISTRY,
            abi: [{ inputs: [{ name: 'tokenId', type: 'uint256' }], name: 'ownerOf', outputs: [{ name: '', type: 'address' }], stateMutability: 'view', type: 'function' }],
            functionName: 'ownerOf', args: [BigInt(i)],
          })
          if (owner.toLowerCase() === address.toLowerCase()) count++
        } catch { break }
      }
      setMintedCount(count)
    } catch { /* chain read may fail */ }
    finally { setLoadingOnchain(false) }
  }, [address])

  useEffect(() => { if (isConnected) fetchOnchainData() }, [isConnected, fetchOnchainData])

  // Stats
  const activeCount = subscriptions?.filter(s => s.isActive).length ?? 0
  const totalSpent = subscriptions?.reduce((acc, s) => acc + Number(s.totalPaid || 0), 0) ?? 0
  const totalUsage = subscriptions?.reduce((acc, s) => acc + Number(s.currentUsage || 0), 0) ?? 0

  const statCards = [
    { icon: Wallet, label: t('userDashboard.myAgents'), value: myAgents.length, color: 'text-accent-purple', bg: 'bg-accent-purple/10' },
    { icon: CheckCircle, label: t('userDashboard.activeSubs'), value: activeCount, color: 'text-green-400', bg: 'bg-green-400/10' },
    { icon: Activity, label: t('userDashboard.totalCalls'), value: totalUsage, color: 'text-accent-cyan', bg: 'bg-accent-cyan/10' },
    { icon: TrendingUp, label: t('userDashboard.totalSpent'), value: `Ξ${(totalSpent / 1e18).toFixed(4)}`, color: 'text-yellow-400', bg: 'bg-yellow-400/10' },
  ]

  const filteredSubscriptions = subscriptions?.filter(sub => {
    if (activeTab === 'active') return sub.isActive === true
    if (activeTab === 'expired') return sub.isActive === false
    return true
  }) || []

  if (!isConnected) {
    return (
      <AppLayout><div className="max-w-4xl mx-auto text-center py-20">
        <AlertCircle className="w-16 h-16 text-accent-purple/40 mx-auto mb-4" />
        <h2 className="heading-md mb-3">{t('userDashboard.connectWallet')}</h2>
        <p className="body text-text-muted">{t('userDashboard.connectHint')}</p>
      </div></AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto py-8 px-6 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="heading-md">{t('userDashboard.title')}</h1>
            <p className="body text-text-secondary mt-1">{t('userDashboard.subtitle')}</p>
          </div>
          <div className="flex gap-3">
            <Link href="/user/agent-wallets" className="btn-secondary text-sm py-2"><Wallet className="w-4 h-4" /> {t('userDashboard.agentWallets')}</Link>
            <Link href="/user/plans" className="btn-secondary text-sm py-2"><CreditCard className="w-4 h-4" /> {t('userDashboard.plans')}</Link>
            <Link href="/user/schedules" className="btn-secondary text-sm py-2"><CalendarClock className="w-4 h-4" /> {t('userDashboard.schedules')}</Link>
            <Link href="/user/settings" className="btn-secondary text-sm py-2"><Settings className="w-4 h-4" /> {t('userDashboard.settings')}</Link>
            <Link href="/marketplace" className="btn-primary text-sm py-2"><Sparkles className="w-4 h-4" /> {t('userDashboard.explore')}</Link>
          </div>
        </div>

        {/* Stats cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map(s => (
            <div key={s.label} className="glass-card p-5">
              <div className={`w-9 h-9 rounded-lg ${s.bg} flex items-center justify-center mb-3`}>
                <s.icon className={`w-4.5 h-4.5 ${s.color}`} />
              </div>
              <div className="text-xs text-text-muted mb-1">{s.label}</div>
              <div className="text-2xl font-bold">{s.value}</div>
            </div>
          ))}
        </div>

        {/* My Agents Row */}
        {myAgents.length > 0 && (
          <div className="glass-card p-6">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><Brain className="w-5 h-5 text-accent-purple" /> {t('userDashboard.myAgents')}</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {myAgents.slice(0, 6).map(agent => (
                <Link key={agent.id} href={`/marketplace/agent/${agent.id}`} className="p-4 rounded-xl bg-white/3 border border-white/5 hover:bg-white/5 transition-colors">
                  <div className="font-medium text-sm truncate">{agent.metadata?.name || t('userDashboard.agentNumber', { id: agent.id })}</div>
                  <p className="text-xs text-text-muted line-clamp-1 mt-0.5">{agent.metadata?.description}</p>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Subscriptions */}
        <div className="glass-card">
          <div className="p-6 border-b border-white/5 flex justify-between items-center">
            <h2 className="text-lg font-semibold">{t('userDashboard.mySubscriptions')}</h2>
            <button onClick={() => refetchSubscriptions()} disabled={isLoading} className="text-text-muted hover:text-text-secondary">
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex gap-6 px-6 py-3 border-b border-white/5 text-sm">
            {(['active', 'expired', 'all'] as const).map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`pb-2 px-1 border-b-2 capitalize transition-colors ${
                  activeTab === tab ? 'border-accent-purple text-text-primary' : 'border-transparent text-text-muted hover:text-text-secondary'
                }`}>{tab}</button>
            ))}
          </div>
          <div className="p-6">
            {isLoading ? (
              <div className="text-center py-12"><RefreshCw className="w-8 h-8 text-text-muted animate-spin mx-auto mb-3" /></div>
            ) : filteredSubscriptions.length === 0 ? (
              <div className="text-center py-12">
                <Brain className="w-12 h-12 text-text-muted mx-auto mb-3 opacity-30" />
                <p className="text-text-secondary">{t('userDashboard.noSubscriptions')}</p>
                <Link href="/marketplace" className="inline-block mt-4 btn-primary text-sm">{t('userDashboard.browseAgents')}</Link>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubscriptions.map(sub => {
                  const agent = allAgents.find(a => a.id === Number(sub.agentId))
                  const isActive = sub.isActive === true
                  return (
                    <div key={sub.subscriptionId.toString()} className="glass-card-hover p-5 rounded-xl border border-white/5">
                      <div className="flex items-start justify-between">
                        <div className="flex gap-4 flex-1">
                          <div className="w-12 h-12 rounded-xl bg-accent-purple/10 flex items-center justify-center flex-shrink-0">
                            <Brain className="w-6 h-6 text-accent-purple" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <h3 className="font-semibold truncate">{agent?.metadata?.name || t('userDashboard.agentNumber', { id: sub.agentId })}</h3>
                              <span className={`text-xs px-2 py-0.5 rounded-full ${isActive ? 'bg-green-400/10 text-green-400' : 'bg-text-muted/10 text-text-muted'}`}>
                                {isActive ? t('userDashboard.active') : t('userDashboard.expired')}
                              </span>
                            </div>
                            <p className="text-sm text-text-muted line-clamp-1">{agent?.metadata?.description}</p>
                            <div className="flex flex-wrap gap-3 text-xs text-text-muted mt-2">
                              <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {new Date(Number(sub.startDate) * 1000).toLocaleDateString()}</span>
                              <span className="flex items-center gap-1"><Activity className="w-3 h-3" /> {Number(sub.currentUsage) || 0} {t('userDashboard.calls')}</span>
                              <span className="flex items-center gap-1"><CreditCard className="w-3 h-3" /> Ξ{(Number(sub.totalPaid || 0) / 1e18).toFixed(4)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2 ml-4 flex-shrink-0">
                          <Link href={`/user/chat/${sub.agentId}`} className="btn-primary text-xs py-1.5 px-3"><MessageSquare className="w-3.5 h-3.5" /> {t('userDashboard.chat')}</Link>
                        </div>
                      </div>
                      {isActive && sub.endDate > 0 && (
                        <div className="mt-4 p-3 rounded-lg bg-yellow-400/5 border border-yellow-400/10 text-sm text-yellow-400/80 flex justify-between">
                          <span>{t('userDashboard.expires', { date: new Date(Number(sub.endDate) * 1000).toLocaleDateString() })}</span>
                          <Link href={`/user/subscriptions/${sub.subscriptionId}`} className="font-medium hover:text-yellow-400">{t('userDashboard.renew')}</Link>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* A2A Tasks（上链任务：创建 + 查看记录） */}
        <div className="glass-card">
          <button onClick={() => setA2aOpen(!a2aOpen)} className="w-full p-6 flex items-center justify-between gap-4 text-left">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-accent-cyan/10 flex items-center justify-center"><Cpu className="w-5 h-5 text-accent-cyan" /></div>
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">{t('userDashboard.a2aTitle')}</h2>
                <p className="text-xs text-text-muted mt-0.5">{t('a2a.desc')}</p>
              </div>
              {workerStatus && (
                <div className={`ml-2 flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full ${
                  workerStatus.running ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${workerStatus.running ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`} />
                  {workerStatus.running ? t('a2a.workerRunning') : t('a2a.workerStopped')}
                </div>
              )}
            </div>
            <ChevronDown className={`w-5 h-5 text-text-muted transition-transform ${a2aOpen ? 'rotate-180' : ''}`} />
          </button>

          {a2aOpen && (
            <div className="px-6 pb-6 space-y-4">
              {/* 状态与操作 */}
              <div className="flex flex-wrap items-center gap-3">
                {workerStatus && (
                  <>
                    <span className="text-xs text-text-muted">
                      <Zap className="w-3 h-3 inline mr-1 text-accent-cyan" />
                      {t('a2a.autoProcessed')}: {workerStatus.taskCounts?.completed || 0}
                    </span>
                    {(workerStatus.taskCounts?.processing || 0) > 0 && (
                      <span className="text-xs text-accent-cyan flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> {t('a2a.processing')}: {workerStatus.taskCounts?.processing}
                      </span>
                    )}
                    {(workerStatus.taskCounts?.awaiting_payment || 0) > 0 && (
                      <span className="text-xs text-yellow-400 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> {t('a2a.awaitingPayment')}: {workerStatus.taskCounts?.awaiting_payment}
                      </span>
                    )}
                  </>
                )}
                <div className="ml-auto flex items-center gap-2">
                  {isConnected && (
                    <button onClick={() => { setCreateError(null); setCreateTxHash(null); setShowCreate(true) }}
                      className="btn-primary text-sm py-2 px-4 flex items-center gap-2">
                      <Plus className="w-4 h-4" /> {t('a2a.createTask')}
                    </button>
                  )}
                  <button onClick={fetchTasks} disabled={loadingTasks} className="btn-secondary text-sm py-2 px-3">
                    <RefreshCw className={`w-4 h-4 ${loadingTasks ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Create Task Panel */}
              {showCreate && (
                <CreateTaskPanel
                  agents={agents}
                  subscribedIds={myAgentIds}
                  creating={creating}
                  createTxHash={createTxHash}
                  createError={createError}
                  onSubmit={handleCreateTask}
                  onClose={() => setShowCreate(false)}
                />
              )}

              {/* Complete Task Modal */}
              {completeTarget !== null && (
                <CompleteTaskModal
                  key={completeTarget}
                  taskId={completeTarget}
                  initialOutput={initialCompleteOutput}
                  llmModel={gwForComplete?.llm_model}
                  error={createError}
                  onSubmit={handleCompleteTask}
                  onClose={() => setCompleteTarget(null)}
                />
              )}

              {/* Alerts */}
              {contractWarning && (
                <div className="p-4 rounded-xl bg-amber-400/5 border border-amber-400/10 text-sm text-amber-400 flex items-center gap-2">
                  <Info className="w-4 h-4 flex-shrink-0" />{t('a2a.upgradeNote')}
                </div>
              )}
              {taskError && (
                <div className="p-4 rounded-xl bg-red-400/5 border border-red-400/10 text-sm text-red-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" /> {taskError}
                </div>
              )}

              {/* Filters */}
              {tasks.length > 0 && (
                <div className="flex gap-1 p-1 bg-white/3 rounded-xl w-fit">
                  {(['all', 'active', 'completed'] as TaskFilter[]).map(f => (
                    <button key={f} onClick={() => setFilter(f)}
                      className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${filter === f ? 'bg-white/10 text-text-primary' : 'text-text-muted hover:text-text-secondary'}`}>
                      {f === 'all' ? t('a2a.filterAll') : f === 'active' ? t('a2a.filterActive') : t('a2a.filterCompleted')}
                    </button>
                  ))}
                </div>
              )}

              {/* Task List */}
              {loadingTasks ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="w-8 h-8 text-text-muted animate-spin" /></div>
              ) : filteredTasks.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-14 h-14 rounded-2xl bg-accent-cyan/10 flex items-center justify-center mx-auto mb-3">
                    <ArrowRight className="w-7 h-7 text-accent-cyan/40" />
                  </div>
                  <h3 className="font-semibold mb-1">{t('a2a.noTasks')}</h3>
                  <p className="body text-text-muted mb-4 max-w-md mx-auto">{t('a2a.noTasksDesc')}</p>
                  {isConnected && (
                    <button onClick={() => { setCreateError(null); setCreateTxHash(null); setShowCreate(true) }}
                      className="btn-primary text-sm py-2 px-6">
                      <Plus className="w-4 h-4" /> {t('a2a.createTask')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTasks.map(task => (
                    <TaskItem key={task.taskId} task={task} gw={gatewayStatuses[task.taskId]} isMine={isMyTask(task)}
                      gatewayUrl={GATEWAY_URL} userAddress={address} onOpenComplete={openComplete} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  )
}
