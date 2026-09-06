// ---------------------------------------------------------------------------
// Actora — PocketX 白标品牌（C-3 品牌主题的单一来源）
// ---------------------------------------------------------------------------
// 白标 UI 消费方式：钱包组件用 Tailwind `brand-*` token（引用 CSS 变量
// `--brand-primary`）渲染品牌主色，由 usePocketxWallet 暴露的 `brand` 驱动；
// 换白标只需改本文件（或后续 env 注入），钱包 UI 零硬编码品牌色。
// ---------------------------------------------------------------------------

import { defineBrand } from '@pocketx/sdk'
import type { Brand } from '@pocketx/sdk'

/** Actora 白标品牌（defineBrand 缺省字段回退 SDK DEFAULT_BRAND） */
export const ACTORA_BRAND: Brand = defineBrand({
  name: 'Actora',
  shortName: 'AX',
  primaryColor: '#8b5cf6',
})

/** 品牌 → CSS 变量（Tailwind `brand-*` 颜色 token 引用；缺省用 Actora 品牌） */
export function brandCssVars(brand: Brand = ACTORA_BRAND): Record<string, string> {
  return { '--brand-primary': brand.primaryColor }
}
