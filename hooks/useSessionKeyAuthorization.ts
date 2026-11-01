// ---------------------------------------------------------------------------
// Actora — useSessionKeyAuthorization Hook（按次 session 授权 · Keel v1）
// ---------------------------------------------------------------------------
// 2026-10-23：预充值余额轨道下线，改为网关按次 session 授权（spend-policy/session）：
//   enable（返回 owner 待签 digest）→ 钱包裸签 → confirm（上链）→ 任务恢复。
// 撤销同样是两段式：prepare（返回冻结的撤销 digest）→ 裸签 → 提交。
// 资金始终留在用户智能账户，网关按花费策略用 session key 代付后 verify。
// ---------------------------------------------------------------------------

'use client'

import { useCallback, useEffect, useState } from 'react'
import { useWalletClient } from 'wagmi'
import i18n from '@/lib/i18n'

export interface SessionKeyInfo {
  enabled: boolean
  chain: string
  chainId: number
  /** x402-pay 白名单收款地址（/session-key/info 返回）。 */
  payTo?: string
}

export interface SessionKeyStatus {
  enabled: boolean
  authorized: boolean
  /** 智能账户地址（Keel v1：session 的链上载体）。 */
  accountAddress?: string
  /** session signer 地址（网关代付时使用的 session key）。 */
  sessionSigner?: string
  /** unix 秒 */
  validUntil?: number
}

export const SESSION_KEY_BUDGET_PRESETS = [5, 10, 50] as const
export const SESSION_KEY_VALID_DAYS = 30
const WEI_PER_TOKEN = BigInt('1000000000000000000')

export interface UseSessionKeyAuthorizationOptions {
  gatewayUrl: string
  userAddress?: string
  /** 登录用户 access_token（JWT）；spend-policy/session 端点必须带鉴权。 */
  accessToken?: string | null
  /** contracts 白名单收款地址；缺省取 /session-key/info 返回的 payTo。 */
  payTo?: string
  /** 单次任务价（代币最小单位；USDC 6 位）。 */
  priceWei?: string
  /**
   * 402 指定的结算代币（ERC-20 合约地址）。传入即按 `tokenCaps` 授权
   * （082：按次固定 USDC），额度 = 预算 × 10^decimals。
   */
  token?: string
  tokenDecimals?: number
}

export function useSessionKeyAuthorization({ gatewayUrl, userAddress, accessToken, payTo: payToProp, priceWei, token, tokenDecimals }: UseSessionKeyAuthorizationOptions) {
  const { data: walletClient } = useWalletClient()

  const [info, setInfo] = useState<SessionKeyInfo | null>(null)
  const [status, setStatus] = useState<SessionKeyStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const authHeaders = useCallback((): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  }), [accessToken])

  // 能力开关（公开）+ 当前链的授权状态（需登录）。
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`${gatewayUrl}/api/v1/a2a/session-key/info`)
      const d = (await r.json()) as SessionKeyInfo
      setInfo(d)
      if (!d.enabled || !userAddress) { setStatus(null); return }
      const s = await fetch(`${gatewayUrl}/api/v1/spend-policy/session`, { headers: authHeaders() })
      if (!s.ok) return // 未登录/无权限 → 保持隐藏
      const body = (await s.json()) as {
        sessions?: Array<{ chain: string; accountAddress: string; status: string; validUntil: number; sessionSigner: string }>
      }
      const row = body.sessions?.find((x) => x.chain === d.chain)
      setStatus({
        enabled: true,
        authorized: row?.status === 'enabled',
        ...(row ? { accountAddress: row.accountAddress, sessionSigner: row.sessionSigner, validUntil: row.validUntil } : {}),
      })
    } catch { /* 能力未启用或网络异常 → 保持隐藏 */ }
  }, [gatewayUrl, userAddress, authHeaders])

  useEffect(() => { refresh() }, [refresh])

  /**
   * 按次授权：创建 session（必要时顺带部署账户）→ 钱包裸签 digest → confirm 上链。
   * 成功返回智能账户地址；失败返回 null（错误已写入 error）。
   */
  const authorize = useCallback(async (maxTotal: number): Promise<string | null> => {
    if (!walletClient || !info || !userAddress) return null
    if (!accessToken) { setError(i18n.t('useSessionKeyAuthorization.loginRequired')); return null }
    if (!maxTotal || maxTotal < 1) { setError(i18n.t('useSessionKeyAuthorization.invalidBudget')); return null }
    const payTo = payToProp || info.payTo
    if (!payTo) { setError(i18n.t('useSessionKeyAuthorization.payToNotConfigured')); return null }

    setError(null)
    setBusy(true)
    try {
      const validUntil = Math.floor(Date.now() / 1000) + SESSION_KEY_VALID_DAYS * 86400
      const periodSeconds = SESSION_KEY_VALID_DAYS * 86400

      let policy: Record<string, unknown>
      if (token) {
        // 082：ERC-20（USDC）按次 —— 链上硬约束是 tokenCap（targets=[token] +
        // tokenLimits），收款人在 transfer calldata 里可任意；原生币额度置 0，
        // 避免同一 session 顺带放开原生币支出。
        const decimals = Number.isInteger(tokenDecimals) && (tokenDecimals as number) >= 2 ? (tokenDecimals as number) : 6
        const unit = BigInt(10) ** BigInt(decimals)
        const budgetUnits = BigInt(Math.floor(maxTotal)) * unit
        policy = {
          version: 1,
          maxPerTxWei: '0',
          periodSeconds,
          periodLimitWei: '0',
          maxCalls: 0,
          allowedTargets: {},
          tokenCaps: [{ chain: info.chain, token, periodAmountWei: budgetUnits.toString(), periodSeconds }],
          skipWhenSubscribed: true,
          approvalAboveWei: '0',
          validUntil,
        }
      } else {
        // 预算 → 花费策略：周期上限 = 预算，收款人白名单 = payTo，有效期内不限次数。
        const budgetWei = BigInt(Math.floor(maxTotal)) * WEI_PER_TOKEN
        const price = priceWei && /^\d+$/.test(priceWei) ? BigInt(priceWei) : BigInt(0)
        const perTxWei = price > BigInt(0) && price < budgetWei ? price : budgetWei
        policy = {
          version: 1,
          maxPerTxWei: perTxWei.toString(),
          periodSeconds,
          periodLimitWei: budgetWei.toString(),
          maxCalls: 0,
          allowedTargets: { [info.chain]: [payTo] },
          tokenCaps: [],
          skipWhenSubscribed: true,
          approvalAboveWei: '0',
          validUntil,
        }
      }

      // 1. 网关冻结 enable 的 userOp → 返回 owner 待签 digest（此时不产生链上操作）。
      setStep(i18n.t('useSessionKeyAuthorization.stepCreatingSession'))
      const enableRes = await fetch(`${gatewayUrl}/api/v1/spend-policy/session/enable`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ chain: info.chain, policy }),
      })
      const enable = (await enableRes.json()) as {
        digest?: string
        accountAddress?: string
        sessionSigner?: string
        message?: string
      }
      if (!enableRes.ok || !enable.digest) {
        throw new Error(enable.message || i18n.t('useSessionKeyAuthorization.createFailed'))
      }

      // 2. 用户对 digest 裸签（eth_sign 语义；digest 已绑定 nonce/gas，不可重建）。
      setStep(i18n.t('useSessionKeyAuthorization.stepSignInWallet'))
      const acct = walletClient.account ?? (userAddress as `0x${string}`)
      setSigning(true)
      let signature: `0x${string}`
      try {
        signature = await walletClient.signMessage({
          account: acct,
          message: { raw: enable.digest as `0x${string}` },
        })
      } finally {
        setSigning(false)
      }

      // 3. 提交签名 → 上链 → 网关落 status='enabled'。
      setStep(i18n.t('useSessionKeyAuthorization.stepConfirming'))
      const confirmRes = await fetch(`${gatewayUrl}/api/v1/spend-policy/session/confirm`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ chain: info.chain, ownerSignature: signature }),
      })
      const confirm = (await confirmRes.json()) as { receiptSuccess?: boolean; message?: string }
      if (!confirmRes.ok || !confirm.receiptSuccess) {
        throw new Error(confirm.message || i18n.t('useSessionKeyAuthorization.confirmFailed'))
      }

      setStep(null)
      await refresh()
      return enable.accountAddress ?? enable.sessionSigner ?? null
    } catch (e: any) {
      const msg = String(e?.message || e)
      if (msg.includes('User rejected') || msg.includes('denied') || msg.includes('rejected')) {
        setError(i18n.t('useSessionKeyAuthorization.cancelled'))
      } else {
        setError(msg)
      }
      setStep(null)
      return null
    } finally {
      setBusy(false)
    }
  }, [walletClient, info, userAddress, accessToken, payToProp, priceWei, token, tokenDecimals, gatewayUrl, authHeaders, refresh])

  /** 两段式撤销：prepare（冻结撤销 op）→ 钱包裸签 digest → 提交上链。 */
  const revoke = useCallback(async (): Promise<boolean> => {
    if (!walletClient || !info || !userAddress) return false
    if (!accessToken) { setError(i18n.t('useSessionKeyAuthorization.loginRequired')); return false }
    setError(null)
    setBusy(true)
    try {
      setStep(i18n.t('useSessionKeyAuthorization.stepPreparingRevoke'))
      const prepRes = await fetch(`${gatewayUrl}/api/v1/spend-policy/session/revoke`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ chain: info.chain }),
      })
      const prep = (await prepRes.json()) as { digest?: string; message?: string }
      if (!prepRes.ok || !prep.digest) {
        throw new Error(prep.message || i18n.t('useSessionKeyAuthorization.revokeFailed'))
      }

      setStep(i18n.t('useSessionKeyAuthorization.stepSignInWallet'))
      const acct = walletClient.account ?? (userAddress as `0x${string}`)
      setSigning(true)
      let signature: `0x${string}`
      try {
        signature = await walletClient.signMessage({
          account: acct,
          message: { raw: prep.digest as `0x${string}` },
        })
      } finally {
        setSigning(false)
      }

      setStep(i18n.t('useSessionKeyAuthorization.stepConfirming'))
      const res = await fetch(`${gatewayUrl}/api/v1/spend-policy/session/revoke`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ chain: info.chain, ownerSignature: signature, userOpHash: prep.digest }),
      })
      const data = (await res.json()) as { revoked?: boolean; message?: string }
      if (!res.ok || !data.revoked) {
        throw new Error(data.message || i18n.t('useSessionKeyAuthorization.revokeFailed'))
      }
      await refresh()
      return true
    } catch (e: any) {
      const msg = String(e?.message || e)
      if (msg.includes('User rejected') || msg.includes('denied') || msg.includes('rejected')) {
        setError(i18n.t('useSessionKeyAuthorization.cancelled'))
      } else {
        setError(msg)
      }
      return false
    } finally {
      setStep(null)
      setBusy(false)
    }
  }, [walletClient, info, userAddress, accessToken, gatewayUrl, authHeaders, refresh])

  return {
    info, status, busy, signing, step, error, walletClient,
    authorize, revoke, refresh,
    // 供组件在授权之外的附加步骤（如任务卡 retry）复用同一套状态。
    setStep, setError, setBusy,
  }
}
