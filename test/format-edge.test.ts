// formatOxa 边界口径补充单测。
// 口径：≥1000 → 整数；≥1 → 3 位小数；否则 → 6 位小数；空值 → '0'。
import { describe, expect, it } from 'vitest'
import { formatOxa } from '@/lib/format'

const ONE = 10n ** 18n

describe('formatOxa 边界口径', () => {
  it('0 走 6 位小数分支', () => {
    expect(formatOxa(0)).toBe('0.000000')
    expect(formatOxa(0n)).toBe('0.000000')
    expect(formatOxa('0')).toBe('0.000000')
  })

  it('0.5 保持 6 位小数', () => {
    expect(formatOxa(5n * 10n ** 17n)).toBe('0.500000')
    expect(formatOxa(5e17)).toBe('0.500000')
    expect(formatOxa('500000000000000000')).toBe('0.500000')
  })

  it('1 是 3 位小数分支的下界', () => {
    expect(formatOxa(ONE)).toBe('1.000')
    expect(formatOxa(1e18)).toBe('1.000')
    expect(formatOxa('1000000000000000000')).toBe('1.000')
  })

  it('999.999 仍走 3 位小数分支', () => {
    expect(formatOxa(999999n * 10n ** 15n)).toBe('999.999')
    expect(formatOxa('999999000000000000000')).toBe('999.999')
  })

  it('1000 是整数分支的下界', () => {
    expect(formatOxa(1000n * ONE)).toBe('1000')
    expect(formatOxa(1e21)).toBe('1000')
    expect(formatOxa('1000000000000000000000')).toBe('1000')
  })

  it('大数按 Number 精度与整数分支展示', () => {
    expect(formatOxa(10n ** 24n)).toBe('1000000')
    expect(formatOxa(1e24)).toBe('1000000')
    // 超出 Number 安全整数范围时按 Number 精度展示。
    expect(formatOxa(1234567890123456789012345n)).toBe('1234568')
    // 结果 n 低于 1e21 时仍输出完整整数。
    expect(formatOxa(10n ** 36n)).toBe('1000000000000000000')
    // 结果 n ≥ 1e21 时 Number#toFixed 返回指数形式。
    expect(formatOxa(10n ** 39n)).toBe('1e+21')
  })
})
