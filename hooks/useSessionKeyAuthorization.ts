// ---------------------------------------------------------------------------
// Actora — useSessionKeyAuthorization Hook（Session Key 免确认授权 · 共享）
// ---------------------------------------------------------------------------
// SessionKeyAuthorizeCard（A2A 任务卡）与 AgentWalletSessionKeyCard（Agent 支付
// 钱包通用授权）同源的完整授权流程：
//   生成 keypair → 引擎 nonce → EIP-712 签名 SessionAuth → 经 Gateway 创建会话 →
//   一次性充值 sessionAddress（预算 + gas 储备）。
// 参数化差异：payTo 来源（prop 或 /session-key/info 返回）、gas 储备估算策略
// （按单次任务价估算次数或固定 10 次）、gatewayUrl 来源；组件负责自身差异
// （retry 任务 / onChanged 回调 / 展示状态）。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { getGasPrice } from 'viem/actions'
import { useWalletClient } from 'wagmi'
import i18n from '@/lib/i18n'

export interface SessionKeyInfo {
  enabled: boolean
  chain: string
  chainId: number
  baseUrl: string
  /** x402-pay 白名单收款地址（/session-key/info 返回；供通用授权取用）。 */
  payTo?: string
  /** infraX「撤销时余额退回主钱包」是否已交付；false 时前端禁用「撤销并提取」。 */
  balanceReturnEnabled?: boolean
}

export interface SessionKeyStatus {
  enabled: boolean
  authorized: boolean
  sessionAddress?: string
  maxPerTx?: string
  maxTotal?: string
  totalSpent?: string
  validUntil?: string
}

export const SESSION_KEY_BUDGET_PRESETS = [5, 10, 50] as const
export const SESSION_KEY_VALID_DAYS = 30
const WEI_PER_TOKEN = BigInt('1000000000000000000')
const GAS_PER_TX = BigInt(21000) // EOA 原生转账 data=0x

export interface UseSessionKeyAuthorizationOptions {
  gatewayUrl: string
  userAddress?: string
  /** 登录用户 access_token（JWT），用于带鉴权的 status 查询（/billing/balance）。 */
  accessToken?: string | null
  /** contracts 白名单收款地址；缺省取 /session-key/info 返回的 payTo。 */
  payTo?: string
  /** 提供单次任务价（wei）时按 ceil(budget/price) 估算 gas 储备次数；缺省固定 10 次。 */
  priceWei?: string
}

export function useSessionKeyAuthorization({ gatewayUrl, userAddress, accessToken, payTo: payToProp, priceWei }: UseSessionKeyAuthorizationOptions) {
  const { data: walletClient } = useWalletClient()

  const [info, setInfo] = useState<SessionKeyInfo | null>(null)
  const [status, setStatus] = useState<SessionKeyStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // 能力开关 + 当前授权状态（engine info → billing/balance 的 sessionKey 状态）。
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/info`)
      const d = (await r.json()) as SessionKeyInfo
      setInfo(d)
      if (d.enabled && userAddress) {
        const s = await fetch(`${gatewayUrl}/api/v1/billing/balance`, {
          headers: {
            'X-End-User-Id': userAddress,
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
        })
        const b = (await s.json()) as { sessionKey?: SessionKeyStatus }
        if (b.sessionKey) setStatus(b.sessionKey)
      }
    } catch { /* 能力未启用或网络异常 → 保持隐藏 */ }
  }, [gatewayUrl, userAddress, accessToken])

  useEffect(() => { refresh() }, [refresh])

  /**
   * 授权 Session Key 并一次性充值。成功返回 sessionAddress；失败返回 null（错误已写入 error）。
   */
  const authorize = useCallback(async (maxTotal: number): Promise<string | null> => {
    if (!walletClient || !info || !userAddress) return null
    if (!maxTotal || maxTotal < 1) { setError(i18n.t('useSessionKeyAuthorization.invalidBudget')); return null }
    const payTo = payToProp || info.payTo
    if (!payTo) { setError(i18n.t('useSessionKeyAuthorization.payToNotConfigured')); return null }

    setError(null)
    setBusy(true)
    try {
      // 1. 生成 session keypair（sessionAddress 须进入签名消息）。
      setStep(i18n.t('useSessionKeyAuthorization.stepGeneratingKey'))
      const pk = generatePrivateKey()
      const sessionAccount = privateKeyToAccount(pk)
      const sessionAddressLocal = sessionAccount.address

      // 2. 引擎 nonce（公开端点）。
      setStep(i18n.t('useSessionKeyAuthorization.stepFetchingNonce'))
      const nonceRes = await fetch(`${info.baseUrl}/api/v1/nonce?user=${encodeURIComponent(userAddress)}`)
      const nonceData = (await nonceRes.json()) as { data?: { nonce?: string } }
      const nonce = nonceData.data?.nonce
      if (!nonceRes.ok || !nonce) throw new Error(i18n.t('useSessionKeyAuthorization.nonceFailed'))

      // 3. EIP-712 签名 SessionAuth（域与引擎 eip712.ts 完全一致）。
      setStep(i18n.t('useSessionKeyAuthorization.stepSignInWallet'))
      const validUntil = Math.floor(Date.now() / 1000) + SESSION_KEY_VALID_DAYS * 86400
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
            contracts: JSON.stringify([payTo]), // 仅允许向 Actora payTo 转账
            validUntil: BigInt(validUntil),
            maxPerTx: BigInt(1),                // 引擎 R-1：uint256 整数；作单笔安全上限
            maxTotal: BigInt(maxTotal),         // 累计限额（BNB 整数）
          },
        })
      } finally {
        setSigning(false)
      }

      // 4. 经 Gateway 代理创建会话（引擎 /sessions 需 Bearer token，token 不下发浏览器）。
      setStep(i18n.t('useSessionKeyAuthorization.stepCreatingSession'))
      const createRes = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signature,
          chain: info.chain,
          permissions: { contracts: [payTo] }, // 纯 value 转账，无函数白名单
          validDays: SESSION_KEY_VALID_DAYS,
          maxPerTx: '1',
          maxTotal: String(maxTotal),
          userAddress,
          nonce,
          sessionPublicKey: sessionAddressLocal,
          sessionPrivateKey: pk,
          validUntil,
        }),
      })
      const createData = (await createRes.json()) as {
        data?: { id?: string; sessionAddress?: string }
        message?: string
        errorCode?: string
      }
      if (!createRes.ok) {
        if (createData.errorCode === 'DUPLICATE_SESSION') {
          throw new Error(i18n.t('useSessionKeyAuthorization.duplicateSession'))
        }
        throw new Error(createData.message || i18n.t('useSessionKeyAuthorization.createFailed'))
      }
      const createdAddress = createData.data?.sessionAddress || sessionAddressLocal

      // 5. 一次性 fund sessionAddress（预算 + gas 储备，+10% margin）。
      setStep(i18n.t('useSessionKeyAuthorization.stepFunding'))
      const budgetWei = BigInt(maxTotal) * WEI_PER_TOKEN
      let gasReserveWei = BigInt(0)
      try {
        const gasPrice = await getGasPrice(walletClient)
        let txCount = BigInt(10)
        if (priceWei) {
          const priceBig = BigInt(priceWei) > BigInt(0) ? BigInt(priceWei) : BigInt(1)
          txCount = budgetWei / priceBig + (budgetWei % priceBig > BigInt(0) ? BigInt(1) : BigInt(0))
        }
        gasReserveWei = txCount * GAS_PER_TX * gasPrice
      } catch { /* 保底见下 */ }
      const fundWei = budgetWei + gasReserveWei + gasReserveWei / BigInt(10) // +10% margin
      await walletClient.sendTransaction({
        to: createdAddress as `0x${string}`,
        value: fundWei,
        account: walletClient.account!,
      })

      setStep(null)
      refresh()
      return createdAddress
    } catch (e: any) {
      const msg = String(e?.message || e)
      if (msg.includes('User rejected') || msg.includes('denied') || msg.includes('rejected')) {
        setError(i18n.t('useSessionKeyAuthorization.cancelled'))
      } else if (msg.includes('insufficient funds')) {
        setError(i18n.t('useSessionKeyAuthorization.insufficientFunds'))
      } else {
        setError(msg)
      }
      setStep(null)
      return null
    } finally {
      setBusy(false)
    }
  }, [walletClient, info, userAddress, payToProp, priceWei, gatewayUrl, refresh])

  return {
    info, status, busy, signing, step, error, walletClient,
    authorize, refresh,
    // 供组件在授权之外的附加步骤（如任务卡 retry）复用同一套状态。
    setStep, setError, setBusy,
  }
}

export interface SessionKeyRevokeResult {
  revoked: boolean
  refundAmount?: string
  refundTxHash?: string
  unsupported?: boolean
}

/**
 * 撤销用户当前 active 的 x402-pay Session Key 并提取余额。
 * 需已配置网关 revoke 端点；引擎未交付余额退回（info.balanceReturnEnabled=false）时
 * 网关返回 409 → unsupported=true，调用方可据此禁用按钮。成功返回是否为撤销 + 退回结果。
 */
export async function revokeSessionKey(gatewayUrl: string, userAddress: string): Promise<SessionKeyRevokeResult | null> {
  try {
    const res = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userAddress }),
    })
    const data = (await res.json().catch(() => ({}))) as SessionKeyRevokeResult & { error?: string; errorCode?: string }
    if (!res.ok) {
      return data?.errorCode === 'BALANCE_RETURN_UNSUPPORTED' ? { revoked: false, unsupported: true } : null
    }
    return { revoked: Boolean(data.revoked), ...(data.refundAmount ? { refundAmount: data.refundAmount } : {}), ...(data.refundTxHash ? { refundTxHash: data.refundTxHash } : {}) }
  } catch {
    return null
  }
}
