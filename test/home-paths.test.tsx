// ---------------------------------------------------------------------------
// Actora — 首页分流入口
// ---------------------------------------------------------------------------
// 新用户落地时能直接看到两条发布路径（沙盒 / 直接上链），以及身份选择入口。
// ---------------------------------------------------------------------------
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@/lib/i18n'
import HomePage from '@/app/page'

vi.mock('@/components/layout/Header', () => ({
  Header: () => <div>header</div>,
}))

describe('首页分流入口', () => {
  it('Hero 提供沙盒与直接上链两条路径，并指向身份选择页', () => {
    render(<HomePage />)

    expect(screen.getByText('Start in sandbox').closest('a')?.getAttribute('href')).toBe('/sandbox')
    expect(screen.getByText('Publish on-chain').closest('a')?.getAttribute('href')).toBe('/studio')
    expect(screen.getByText('Choose your path').closest('a')?.getAttribute('href')).toBe('/start')
  })
})
