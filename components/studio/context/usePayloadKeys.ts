// components/studio/context/usePayloadKeys.ts — 发布用 payload 密钥申领与本地兜底
'use client'

import { useCallback, useRef, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { generateKeyPair } from '@actora/sdk/core'
import { gatewayFetchAuthed } from '@/lib/gateway'
import type { PayloadKeyMaterial } from './types'

/** 本地兜底密钥的私钥下载（仅在网关申领失败、发布仍继续时调用）。 */
export function downloadLocalPrivateKey(m: PayloadKeyMaterial): void {
  const blob = new Blob([
    JSON.stringify({
      keyId: m.keyId,
      payloadKeyMode: m.payloadKeyMode,
      publicKey: m.publicKey,
      privateKey: m.privateKey,
      exportedAt: new Date().toISOString(),
    }, null, 2),
  ], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `actora-payload-key-${m.keyId}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export interface PayloadKeysApi {
  keyWarning: string | null
  setKeyWarning: (warning: string | null) => void
  claimedKeyRef: MutableRefObject<PayloadKeyMaterial | null>
  claimPayloadKey: (token: string) => Promise<PayloadKeyMaterial>
}

export function usePayloadKeys({
  resetKeys,
}: {
  /** 由 Provider 回填：resetDraft 时清除 keyWarning。 */
  resetKeys: MutableRefObject<() => void>
}): PayloadKeysApi {
  const { t } = useTranslation()
  const [keyWarning, setKeyWarning] = useState<string | null>(null)

  // 本次发布已申领的 payload 密钥：失败重试时复用同一把（避免产生未绑定的孤儿
  // 密钥），发布成功后清空（下次发布换新的一把，保持「每个 Agent 一把」）。
  const claimedKeyRef = useRef<PayloadKeyMaterial | null>(null)

  /**
   * 申领一把发布用 payload 密钥。优先向网关申领托管密钥；若网关不可用
   * （网络错误 / 503），则本地兜底生成密钥对、发布继续，并在成功后就提示下载私钥。
   * 结果按发布会话缓存，重试复用。
   */
  const claimPayloadKey = useCallback(async (token: string): Promise<PayloadKeyMaterial> => {
    const cached = claimedKeyRef.current
    if (cached) {
      setKeyWarning(cached.hosted ? null : t('studioContext.payloadKeyLocalFallback'))
      return cached
    }
    try {
      const res = await gatewayFetchAuthed('/api/v1/agents/payload-keys', { method: 'POST', token })
      const data = (await res.json().catch(() => null)) as
        | { key?: { keyId: string; publicKey: string; payloadKeyMode: string }; error?: string }
        | null
      if (!res.ok || !data?.key?.publicKey) {
        throw new Error(data?.error || t('studioContext.payloadKeyIssueFailed', { status: res.status }))
      }
      const material: PayloadKeyMaterial = {
        keyId: data.key.keyId,
        publicKey: data.key.publicKey,
        payloadKeyMode: data.key.payloadKeyMode,
        hosted: true,
      }
      claimedKeyRef.current = material
      setKeyWarning(null)
      return material
    } catch (err) {
      console.warn('[Studio] hosted payload key unavailable — falling back to a locally generated key:', err)
      const { privateKey, publicKey } = generateKeyPair()
      const material: PayloadKeyMaterial = {
        keyId: crypto.randomUUID(),
        publicKey,
        payloadKeyMode: 'local',
        hosted: false,
        privateKey,
      }
      claimedKeyRef.current = material
      setKeyWarning(t('studioContext.payloadKeyLocalFallback'))
      return material
    }
  }, [t])

  const reset = useCallback(() => setKeyWarning(null), [])
  resetKeys.current = reset

  return { keyWarning, setKeyWarning, claimedKeyRef, claimPayloadKey }
}
