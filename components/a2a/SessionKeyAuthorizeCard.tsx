// ---------------------------------------------------------------------------
// AgentX — SessionKeyAuthorizeCard Component
// ---------------------------------------------------------------------------
// AItrader REQ-1/REQ-2：awaiting_payment 任务卡片里的「Session Key 自动扣费」入口。
// 端用户一次性授权 x402-pay Session Key（仅允许向 AgentX payTo 转账、纯 value、
// 限额定次、可撤销）并一次性 fund sessionAddress，之后 Gateway 余额不足时自动代付，
// 无需手动预存。
//
// 流程（产品决策 D1/D2）：
//   1. 选预算 maxTotal（OXA 整数档位/自定义）→ maxPerTx 平台预置 "1"（引擎 R-1：
//      uint256 只接受整数，单笔按次 0.001 OXA 恒 < 1，作安全上限即可；累计限额
//      maxTotal 有效）。
//   2. 客户端生成 session keypair → 引擎 GET /nonce → 钱包 EIP-712 签名 SessionAuth
//      （域 "Session Key Engine" v1 + chainId）→ POST /sessions（公开端点，验签把关，
//      会话私钥直达引擎、不经 Gateway）。
//   3. 一次性 fund sessionAddress ≈ maxTotal + gas 储备（≈ n×21000×gasPrice×(1+10%)）。
//   4. POST /api/v1/a2a/tasks/:id/retry → worker 重放 → 余额不足走 session-key 分支
//      自动代签转账 payTo → verify 入账 → 原 refId 扣费放行。
// ---------------------------------------------------------------------------

'use client'

import { useState, useEffect, useCallback } from 'react'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { getGasPrice } from 'viem/actions'
import { useWalletClient, useSignTypedData } from 'wagmi'
import { Loader2, KeyRound, AlertCircle, ArrowRight } from 'lucide-react'

interface SessionKeyInfo {
  enabled: boolean
  chain: string
  chainId: number
  baseUrl: string
}

interface SessionKeyStatus {
  enabled: boolean
  authorized: boolean
  sessionAddress?: string
  maxPerTx?: string
  maxTotal?: string
  totalSpent?: string
  validUntil?: string
}

interface Props {
  gatewayUrl: string
  taskId: number
  payTo: string
  priceWei: string
  userAddress?: `0x${string}`
  onAuthorized: () => void
}

const BUDGET_PRESETS = [5, 10, 50] as const
const VALID_DAYS = 30
const WEI_PER_TOKEN = BigInt('1000000000000000000')
const GAS_PER_TX = BigInt(21000) // EOA 原生转账 data=0x

function tokenToDisplay(wei: string): string {
  const n = Number(wei || 0) / 1e18
  return n >= 1000 ? n.toFixed(0) : n >= 1 ? n.toFixed(3) : n.toFixed(6)
}

export function SessionKeyAuthorizeCard({ gatewayUrl, taskId, payTo, priceWei, userAddress, onAuthorized }: Props) {
  const { data: walletClient } = useWalletClient()

  const [info, setInfo] = useState<SessionKeyInfo | null>(null)
  const [status, setStatus] = useState<SessionKeyStatus | null>(null)
  const [budget, setBudget] = useState<number>(10)
  const [customBudget, setCustomBudget] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sessionAddress, setSessionAddress] = useState<string | null>(null)
  // 仅在 create + fund + retry 全部成功后才视为完成（避免 sessionAddress 一赋值即误显成功）。
  const [done, setDone] = useState(false)

  // 拉取引擎信息（能力开关）+ 当前授权状态（REQ-3）。
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/info`)
      const d = (await r.json()) as SessionKeyInfo
      setInfo(d)
      if (d.enabled && userAddress) {
        const s = await fetch(`${gatewayUrl}/api/v1/billing/balance`, {
          headers: { 'X-End-User-Id': userAddress },
        })
        const b = (await s.json()) as { sessionKey?: SessionKeyStatus }
        if (b.sessionKey) setStatus(b.sessionKey)
      }
    } catch { /* 能力未启用或网络异常 → 保持隐藏 */ }
  }, [gatewayUrl, userAddress])

  useEffect(() => { refresh() }, [refresh])

  // 直接恢复：已有授权时无需再走授权流程。
  // Hooks 必须在任何条件返回之前全部调用（Rules of Hooks）：
  // 若把 useCallback 放到 `if (!info?.enabled) return null` 之后，会导致
  // enabled 从 false→true 时 hook 数量变化，React 抛 #310 并触发 ErrorBoundary。
  const retryTask = useCallback(async () => {
    setBusy(true); setError(null); setStep('正在恢复任务…')
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-End-User-Id': userAddress ?? '' },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Retry failed')
      onAuthorized()
    } catch (e: any) {
      setError(e.message || '恢复失败')
    } finally {
      setBusy(false); setStep(null)
    }
  }, [gatewayUrl, taskId, userAddress, onAuthorized])

  const handleAuthorize = useCallback(async () => {
    if (!walletClient || !info || !userAddress) return
    setError(null)
    const maxTotal = customBudget.trim() !== '' ? Math.max(1, Math.floor(Number(customBudget) || 0)) : budget
    if (!maxTotal || maxTotal < 1) { setError('请输入有效的预算（OXA 整数）'); return }

    setBusy(true)
    try {
      // 1. 客户端生成 session keypair（A-16：sessionAddress 须进入签名消息）。
      setStep('生成会话密钥…')
      const pk = generatePrivateKey()
      const sessionAccount = privateKeyToAccount(pk)
      const sessionAddressLocal = sessionAccount.address
      setSessionAddress(sessionAddressLocal)

      // 2. 引擎 nonce（公开）。
      setStep('获取签名 nonce…')
      const nonceRes = await fetch(`${info.baseUrl}/api/v1/nonce?user=${encodeURIComponent(userAddress)}`)
      const nonceData = (await nonceRes.json()) as { data?: { nonce?: string } }
      const nonce = nonceData.data?.nonce
      if (!nonceRes.ok || !nonce) throw new Error(nonceData.data ? 'nonce 获取失败' : 'nonce 获取失败')

      // 3. EIP-712 签名 SessionAuth（域与引擎 eip712.ts 完全一致）。
      // 用 walletClient.signTypedData 直调 viem（而非 wagmi useSignTypedData 钩子——
      // 该钩子在部分版本下触发 viem「ambiguous primary types」歧义校验错误）。
      setStep('请在钱包中签名授权…')
      const validUntil = Math.floor(Date.now() / 1000) + VALID_DAYS * 86400
      const acct = walletClient.account ?? userAddress
      setSigning(true)
      let signature: `0x${string}`
      try {
        signature = await walletClient.signTypedData({
          account: acct,
          domain: { name: 'Session Key Engine', version: '1', chainId: info.chainId },
          types: {
            SessionAuth: [
              { name: 'nonce', type: 'string' },
              { name: 'sessionAddress', type: 'address' },
              { name: 'contracts', type: 'string' },
              { name: 'validUntil', type: 'uint256' },
              { name: 'maxPerTx', type: 'uint256' },
              { name: 'maxTotal', type: 'uint256' },
            ],
          },
          primaryType: 'SessionAuth',
          message: {
            nonce,
            sessionAddress: sessionAddressLocal as `0x${string}`,
            contracts: JSON.stringify([payTo]),
            validUntil: BigInt(validUntil),
            maxPerTx: BigInt(1),                    // 引擎 R-1：uint256 整数；作单笔安全上限
            maxTotal: BigInt(maxTotal),         // 累计限额（OXA 整数）
          },
        })
      } finally {
        setSigning(false)
      }

      // 4. 创建会话：经 Gateway 代理转发引擎（引擎 /sessions 需 Bearer token，
      //    token 不下发浏览器；引擎仍以 EIP-712 验签把关，会话私钥经 Gateway
      //    代理转发到引擎，不落库、不记录）。
      setStep('创建授权会话…')
      const createRes = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signature,
          chain: info.chain,
          permissions: { contracts: [payTo] },   // x402-pay：纯 value 转账，无函数白名单
          validDays: VALID_DAYS,
          maxPerTx: '1',
          maxTotal: String(maxTotal),
          userAddress,
          nonce,
          sessionPublicKey: sessionAddressLocal,
          sessionPrivateKey: pk,
          validUntil,
        }),
      })
      const createData = (await createRes.json()) as { data?: { id?: string; sessionAddress?: string } }
      if (!createRes.ok) {
        const msg = (createData as any)?.message || '创建会话失败'
        if ((createData as any)?.errorCode === 'DUPLICATE_SESSION') {
          throw new Error('已存在活动授权（重复会话）——可直接「恢复任务」或先撤销旧授权')
        }
        throw new Error(msg)
      }
      const createdAddress = createData.data?.sessionAddress || sessionAddressLocal

      // 5. 一次性 fund sessionAddress（预算 + gas 储备，≈ 引擎 docs §5.2 公式）。
      setStep('一次性充值 sessionAddress（预算 + 手续费储备）…')
      const priceBig = BigInt(priceWei || '1')
      const budgetWei = BigInt(maxTotal) * WEI_PER_TOKEN
      const n = budgetWei / priceBig + (budgetWei % priceBig > BigInt(0) ? BigInt(1) : BigInt(0))
      let gasReserveWei = BigInt(0)
      try { gasReserveWei = n * GAS_PER_TX * (await getGasPrice(walletClient)) } catch { /* 保底见下 */ }
      const fundWei = budgetWei + gasReserveWei + gasReserveWei / BigInt(10) // +10% margin
      await walletClient.sendTransaction({
        to: createdAddress as `0x${string}`,
        value: fundWei,
        account: walletClient.account!,
      })

      setStep('已充值，正在恢复任务…')
      // 6. 触发 worker 重放（session-key 分支自动代付）。
      const retryRes = await fetch(`${gatewayUrl}/api/v1/a2a/tasks/${taskId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-End-User-Id': userAddress },
      })
      const retryData = await retryRes.json()
      if (!retryRes.ok) throw new Error(retryData.error || '恢复任务失败')

      setSessionAddress(createdAddress)
      setStep(null)
      setDone(true)
      onAuthorized()
    } catch (e: any) {
      const msg = String(e?.message || e)
      if (msg.includes('User rejected') || msg.includes('denied') || msg.includes('rejected')) {
        setError('已取消授权签名')
      } else if (msg.includes('insufficient funds')) {
        setError('钱包余额不足，无法完成授权充值')
      } else {
        setError(msg)
      }
      setStep(null)
    } finally {
      setBusy(false)
    }
  }, [walletClient, info, userAddress, budget, customBudget, payTo, priceWei, gatewayUrl, taskId, onAuthorized])

  // 所有 hooks 均已调用，此处再做能力开关的条件返回（不违反 Rules of Hooks）。
  if (!info?.enabled) return null

  return (
    <div className="rounded-lg border border-accent-cyan/20 bg-accent-cyan/5 p-2.5 space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-medium text-accent-cyan">
        <KeyRound className="w-3.5 h-3.5" /> 自动扣费：授权 Session Key（一次授权，多次免预存）
      </div>

      {error && (
        <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {done && sessionAddress && (
        <div className="rounded-lg bg-green-400/10 text-xs text-green-400 p-2 break-all">
          已授权并充值：<span className="font-mono">{sessionAddress.slice(0, 10)}…</span>（正在自动恢复任务）
        </div>
      )}

      {status?.authorized && status.sessionAddress ? (
        <div className="space-y-2">
          <div className="text-[11px] text-text-muted break-all">
            已有授权会话 <span className="font-mono text-accent-cyan">{status.sessionAddress.slice(0, 10)}…</span>
            {' · 已用 '}
            <span className="font-mono text-text-primary">{status.totalSpent ?? '0'}</span>
            {' / '}
            <span className="font-mono text-text-primary">{status.maxTotal} OXA</span>
          </div>
          <button onClick={retryTask} disabled={busy}
            className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
            使用授权自动扣费并恢复任务
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted flex-wrap">
            单次费用 <span className="font-mono text-text-primary">{tokenToDisplay(priceWei)} OXA</span>
            <span>· 预算是累计上限（授权后 Gateway 自动扣至上限）</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {BUDGET_PRESETS.map(p => (
              <button key={p} onClick={() => { setBudget(p); setCustomBudget('') }}
                className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                  customBudget === '' && budget === p
                    ? 'border-accent-cyan bg-accent-cyan/10 text-accent-cyan'
                    : 'border-white/10 text-text-secondary hover:border-white/25'
                }`}>
                {p} OXA
              </button>
            ))}
            <input
              value={customBudget}
              onChange={e => { setCustomBudget(e.target.value); if (e.target.value) setBudget(0) }}
              placeholder="自定义 OXA"
              inputMode="numeric"
              className="w-24 px-2 py-1 rounded-lg text-xs bg-black/30 border border-white/10 focus:border-accent-cyan outline-none"
            />
          </div>
          <button onClick={handleAuthorize} disabled={busy || signing || !walletClient || !userAddress}
            className="btn-primary text-xs py-2 w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {(busy || signing) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            {busy || signing ? (step || '处理中…') : '授权 Session Key 并一次性充值'}
          </button>
          <div className="text-[10px] text-text-muted leading-relaxed">
            一次性签名授权 + 充值预算（含手续费储备），有效期 {VALID_DAYS} 天；仅允许向 AgentX 收款钱包转账、限额定次、可随时撤销。
          </div>
        </div>
      )}
    </div>
  )
}
