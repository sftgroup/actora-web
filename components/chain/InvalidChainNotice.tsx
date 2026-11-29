// ---------------------------------------------------------------------------
// InvalidChainNotice — URL 里的业务链非法 / 缺失时的终止态
// ---------------------------------------------------------------------------
// 设计文档 I3：业务链只来自 `?chain=`，非法值一律显式报错，不静默回退默认链。
// 使用本组件的页面必须**不挂载**任何数据 hook / 写操作，避免读到别的链上的数据。
// ---------------------------------------------------------------------------
'use client'

import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import { AlertCircle } from 'lucide-react'
import { CHAINS as CHAIN_META, PUBLIC_CHAINS, type PublicChainKey } from '@/lib/chains'

interface InvalidChainNoticeProps {
  /** URL 里原始的 chain 值；空 / null 表示缺失。 */
  raw?: string | null
  /** 拼可选链链接用的路径（默认沿用当前路径，只替换 `?chain=`）。 */
  basePath?: string
}

export function InvalidChainNotice({ raw, basePath }: InvalidChainNoticeProps) {
  const { t } = useTranslation()
  const missing = !raw
  const href = (chain: PublicChainKey) => `${basePath ?? ''}?chain=${chain}`

  return (
    <div className="max-w-2xl mx-auto text-center py-24 px-6">
      <AlertCircle className="w-14 h-14 text-red-400/40 mx-auto mb-4" />
      <h2 className="heading-md mb-2">{t('common.invalidChain')}</h2>
      <p className="text-sm text-text-muted mb-6">
        {missing
          ? t('common.invalidChainMissing')
          : t('common.invalidChainHint', { chain: raw })}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {PUBLIC_CHAINS.map((c) => (
          <Link key={c} href={href(c)} className="btn-secondary text-sm px-4 py-2">
            {CHAIN_META[c].shortLabel}
          </Link>
        ))}
      </div>
    </div>
  )
}
