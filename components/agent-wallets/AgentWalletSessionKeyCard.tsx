// ---------------------------------------------------------------------------
// AgentX — AgentWalletSessionKeyCard（C-4 用户侧 Session Key 免确认授权）
// ---------------------------------------------------------------------------
// 与 A2A 任务卡的 SessionKeyAuthorizeCard 同源流程（AItrader REQ-1/REQ-2），但
// 不绑定具体任务：用户为「Agent 支付钱包」做一次通用授权（仅允许向 AgentX payTo
// 转账、纯 value、限额 maxPerTx=1/maxTotal 自选、有效期 30 天）并一次性 fund
// sessionAddress。之后任意委派余额不足时，Gateway 自动经 session-key 引擎代签
// 转账 payTo → 入账 → 扣费放行，无需再手动预存。
//
// 定位：纯 Agent 支付管理 —— 授权对象是「自动代付能力」，不含任何链上资产管理 UI。
// ---------------------------------------------------------------------------

'use client'

import { useState, useEffect, useCallback } from 'react'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { getGasPrice } from 'viem/actions'
import { useWalletClient } from 'wagmi'
import { Loader2, KeyRound, AlertCircle, ShieldCheck } from 'lucide-react'
import { GATEWAY_URL } from '@/lib/gateway'

interface SessionKeyInfo {
  enabled: boolean
  chain: string
  chainId: number
  baseUrl: string
  payTo: string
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

const BUDGET_PRESETS = [5, 10, 50] as const
const VALID_DAYS = 30
const WEI_PER_TOKEN = BigInt('1000000000000000000')
const GAS_PER_TX = BigInt(21000) // EOA 原生转账 data=0x

export function AgentWalletSessionKeyCard({ userAddress, onChanged }: {
  userAddress?: `0x${string}`
  onChanged?: () => void
}) {
  const { data: walletClient } = useWalletClient()

  const [info, setInfo] = useState<SessionKeyInfo | null>(null)
  const [status, setStatus] = useState<SessionKeyStatus | null>(null)
  const [budget, setBudget] = useState<number>(10)
  const [customBudget, setCustomBudget] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  // 能力开关 + 当前授权状态（engine info → billing/balance 的 sessionKey 状态）。
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${GATEWAY_URL}/api/v1/a2a/session-key/info`)
      const d = (await r.json()) as SessionKeyInfo
      setInfo(d)
      if (d.enabled && userAddress) {
        const s = await fetch(`${GATEWAY_URL}/api/v1/billing/balance`, {
          headers: { 'X-End-User-Id': userAddress },
        })
        const b = (await s.json()) as { sessionKey?: SessionKeyStatus }
        if (b.sessionKey) setStatus(b.sessionKey)
      }
    } catch { /* 能力未启用或网络异常 → 隐藏 */ }
  }, [userAddress])

  useEffect(() => { refresh() }, [refresh])

  // Hooks 全部调用后，再做能力开关的条件返回（不违反 Rules of Hooks）。
  const handleAuthorize = useCallback(async () => {
    if (!walletClient || !info || !userAddress || !info.payTo) return
    setError(null)
    const maxTotal = customBudget.trim() !== '' ? Math.max(1, Math.floor(Number(customBudget) || 0)) : budget
    if (!maxTotal || maxTotal < 1) { setError('请输入有效的预算（OXA 整数）'); return }

    setBusy(true)
    try {
      // 1. 生成 session keypair。
      setStep('生成会话密钥…')
      const pk = generatePrivateKey()
      const sessionAccount = privateKeyToAccount(pk)
      const sessionAddressLocal = sessionAccount.address

      // 2. 引擎 nonce（公开端点）。
      setStep('获取签名 nonce…')
      const nonceRes = await fetch(`${info.baseUrl}/api/v1/nonce?user=${encodeURIComponent(userAddress)}`)
      const nonceData = (await nonceRes.json()) as { data?: { nonce?: string } }
      const nonce = nonceData.data?.nonce
      if (!nonceRes.ok || !nonce) throw new Error('nonce 获取失败')

      // 3. EIP-712 签名 SessionAuth（域与引擎 eip712.ts 完全一致）。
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
            contracts: JSON.stringify([info.payTo]), // x402-pay 白名单：仅 AgentX payTo
            validUntil: BigInt(validUntil),
            maxPerTx: BigInt(1),                     // 引擎 R-1：uint256 整数；作单笔安全上限
            maxTotal: BigInt(maxTotal),              // 累计限额（OXA 整数）
          },
        })
      } finally {
        setSigning(false)
      }

      // 4. 经 Gateway 代理创建会话（引擎 /sessions 需 Bearer token，token 不下发浏览器）。
      setStep('创建授权会话…')
      const createRes = await fetch(`${GATEWAY_URL}/api/v1/a2a/session-key/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signature,
          chain: info.chain,
          permissions: { contracts: [info.payTo] }, // 纯 value 转账，无函数白名单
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
          throw new Error('已存在活动授权（重复会话）——无需重复授权，或等现有授权到期后重试')
        }
        throw new Error(msg)
      }
      const createdAddress = createData.data?.sessionAddress || sessionAddressLocal

      // 5. 一次性 fund sessionAddress（预算 + gas 储备：预估 10 次转账 + 10% margin）。
      setStep('一次性充值 sessionAddress（预算 + 手续费储备）…')
      const budgetWei = BigInt(maxTotal) * WEI_PER_TOKEN
      let gasReserveWei = BigInt(0)
      try { gasReserveWei = BigInt(10) * GAS_PER_TX * (await getGasPrice(walletClient)) } catch { /* 保底见下 */ }
      const fundWei = budgetWei + gasReserveWei + gasReserveWei / BigInt(10) // +10% margin
      await walletClient.sendTransaction({
        to: createdAddress as `0x${string}`,
        value: fundWei,
        account: walletClient.account!,
      })

      setDone(true)
      setStep(null)
      onChanged?.()
      refresh()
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
  }, [walletClient, info, userAddress, budget, customBudget, onChanged, refresh])

  if (!info?.enabled) return null
  if (!info.payTo) return null

  const alreadyAuthorized = Boolean(status?.authorized && status.sessionAddress)

  return (
    <div className="rounded-xl border border-accent-cyan/20 bg-accent-cyan/5 p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-accent-cyan">
        <KeyRound className="w-4 h-4" /> Session Key 免确认自动代付
      </div>
      <p className="text-xs text-text-muted leading-relaxed">
        一次性授权 + 充值预算后，自有 Agent 委派任务余额不足时由平台自动代付，无需再手动预存。
        仅允许向 AgentX 收款钱包转账、限额定次、有效期 {VALID_DAYS} 天。
      </p>

      {error && (
        <div className="rounded-lg bg-red-400/10 text-xs text-red-400 p-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {done && (
        <div className="rounded-lg bg-green-400/10 text-xs text-green-400 p-2 flex items-start gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" /> 授权成功——后续委派将自动代付，无需手动操作。
        </div>
      )}

      {alreadyAuthorized ? (
        <div className="space-y-2">
          <div className="text-[11px] text-text-muted break-all">
            已有授权会话 <span className="font-mono text-accent-cyan">{status!.sessionAddress!.slice(0, 10)}…</span>
            {' · 已用 '}
            <span className="font-mono text-text-primary">{status!.totalSpent ?? '0'}</span>
            {' / '}
            <span className="font-mono text-text-primary">{status!.maxTotal} OXA</span>
          </div>
          <div className="text-[10px] text-text-muted">已授权即自动生效；如需调整预算或撤销，请联系平台侧（授权到期自动失效）。</div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted flex-wrap">
            预算为累计上限（授权后自动扣至上限）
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
            一次性签名授权 + 充值预算（含手续费储备）；签名需连接钱包，充值资金来自你的连接钱包。
          </div>
        </div>
      )}
    </div>
  )
}
