'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

export interface DocTocItem {
  id: string
  text: string
  level: number
}

export function DocToc({ items }: { items: DocTocItem[] }) {
  const { t } = useTranslation()
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? '')
  const headingsRef = useRef<HTMLElement[]>([])

  useEffect(() => {
    headingsRef.current = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null)

    const onScroll = () => {
      // 高亮触发线：--toc-offset(96px) 基础上留 24px 余量，与 globals.css 变量派生一致
      const ACTIVE_OFFSET = 120
      let current = ''
      for (const h of headingsRef.current) {
        // Last heading scrolled above the offset line becomes the active one
        if (h.getBoundingClientRect().top <= ACTIVE_OFFSET) current = h.id
      }
      if (!current && headingsRef.current.length > 0) {
        current = headingsRef.current[0].id
      }
      setActiveId((prev) => (prev === current ? prev : current))
    }

    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [items])

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    history.replaceState(null, '', `#${id}`)
  }

  if (items.length === 0) return null

  return (
    <nav
      aria-label={t('docsSdk.onThisPage')}
      className="sticky top-[var(--toc-offset)] max-h-[calc(100vh_-_var(--toc-offset)_-_1rem)] overflow-y-auto pb-8"
    >
      <div className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-3">
        {t('docsSdk.onThisPage')}
      </div>
      <ul className="space-y-0.5 border-l border-border/60">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={(e) => handleClick(e, item.id)}
              className={`block border-l-2 -ml-px py-1 pr-2 text-[13px] leading-snug transition-colors ${
                item.level === 3 ? 'pl-6' : 'pl-3'
              } ${
                activeId === item.id
                  ? 'border-accent-cyan text-accent-cyan font-medium'
                  : 'border-transparent text-text-muted hover:text-text-primary hover:border-border'
              }`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
