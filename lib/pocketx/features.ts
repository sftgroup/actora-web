// ---------------------------------------------------------------------------
// Actora — 钱包功能开关（B-4：FEATURES_JSON 子集）
// ---------------------------------------------------------------------------
// 复用 @pocketx/sdk resolvePocketXFeatures 三层开关：
//   L1 env：NEXT_PUBLIC_FEATURES_JSON（整体 JSON 覆盖）或
//           NEXT_PUBLIC_APP_FEATURE_{ID}_ENABLED（单 flag 覆盖）
//   L2 userPrefs：钱包设置里按用户 toggle（localStorage 持久化）
//   L3 variant：构建级变体（只减不增）
// 钱包 UI（对话/转账/SessionKey/多链切换）按最终 FeatureSet 渲染。
// ---------------------------------------------------------------------------

import { resolvePocketXFeatures, type FeatureSet } from '@pocketx/sdk'

/** 钱包功能 flag 集合（B-4） */
export const WALLET_FEATURE_IDS = ['chat', 'transfer', 'sessionKey', 'multiChain'] as const
export type WalletFeatureId = (typeof WALLET_FEATURE_IDS)[number]

const DEFS = WALLET_FEATURE_IDS.map(id => ({ id, defaultOn: true }))

const FEATURES_PREFS_KEY = 'pocketx-feature-prefs'

/** Next.js 侧 L1 env 注入：NEXT_PUBLIC_ 前缀 → SDK 识别的 FEATURES_JSON / APP_FEATURE_*_ENABLED */
function getWalletFeatureEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {}
  const featuresJson = process.env.NEXT_PUBLIC_FEATURES_JSON
  if (featuresJson) env.FEATURES_JSON = featuresJson
  for (const id of WALLET_FEATURE_IDS) {
    const suffix = id.toUpperCase().replace(/-/g, '_')
    const val = process.env[`NEXT_PUBLIC_APP_FEATURE_${suffix}_ENABLED`]
    if (val !== undefined) env[`APP_FEATURE_${suffix}_ENABLED`] = val
  }
  return env
}

function loadUserPrefs(): { installed?: string[]; disabled?: string[] } {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(FEATURES_PREFS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as { installed?: string[]; disabled?: string[] }
    return {
      installed: Array.isArray(parsed.installed) ? parsed.installed : undefined,
      disabled: Array.isArray(parsed.disabled) ? parsed.disabled : undefined,
    }
  } catch {
    return {}
  }
}

function saveUserPrefs(prefs: { installed: string[]; disabled: string[] }): void {
  try {
    window.localStorage.setItem(FEATURES_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* storage may be unavailable in privacy mode */
  }
}

/** 解析钱包最终功能集合（L1 env + L2 用户偏好 + L3 variant） */
export function resolveWalletFeatures(variant?: string): FeatureSet {
  return resolvePocketXFeatures({
    defs: DEFS,
    env: getWalletFeatureEnv(),
    userPrefs: loadUserPrefs(),
    variant,
  })
}

/** 按用户 toggle 开关（L2，localStorage 持久化）；返回更新后的集合 */
export function toggleWalletFeature(id: WalletFeatureId, on: boolean, variant?: string): FeatureSet {
  const prefs = loadUserPrefs()
  const installed = new Set(prefs.installed ?? [])
  const disabled = new Set(prefs.disabled ?? [])
  if (on) {
    installed.add(id)
    disabled.delete(id)
  } else {
    disabled.add(id)
    installed.delete(id)
  }
  const next = { installed: [...installed], disabled: [...disabled] }
  saveUserPrefs(next)
  return resolvePocketXFeatures({ defs: DEFS, env: getWalletFeatureEnv(), userPrefs: next, variant })
}
