// formatOxa 展示口径单测。
// 全库统一：≥1000 → 整数；≥1 → 3 位小数；否则 → 6 位小数；空值 → '0'。
import { describe, expect, it } from 'vitest'
import { formatOxa } from '@/lib/format'

const ONE = 10n ** 18n

describe('formatOxa', () => {
  it('null / undefined / 空字符串 → 0', () => {
    expect(formatOxa(null)).toBe('0')
    expect(formatOxa(undefined)).toBe('0')
    expect(formatOxa('')).toBe('0')
  })

  it('0 → 6 位小数', () => {
    expect(formatOxa(0)).toBe('0.000000')
    expect(formatOxa(0n)).toBe('0.000000')
    expect(formatOxa('0')).toBe('0.000000')
  })

  it('小于 1 → 6 位小数', () => {
    expect(formatOxa(1)).toBe('0.000000')
    expect(formatOxa(10n ** 17n)).toBe('0.100000')
    expect(formatOxa(5n * 10n ** 17n)).toBe('0.500000')
    expect(formatOxa('999999999999999999')).toBe('1.000')
    expect(formatOxa(1e17)).toBe('0.100000')
  })

  it('1 到 1000 → 3 位小数', () => {
    expect(formatOxa(ONE)).toBe('1.000')
    expect(formatOxa(15n * 10n ** 17n)).toBe('1.500')
    expect(formatOxa(1234567890123456789n)).toBe('1.235')
    expect(formatOxa(999n * ONE)).toBe('999.000')
    expect(formatOxa('1.2346e18')).toBe('1.235')
  })

  it('大于等于 1000 → 整数', () => {
    expect(formatOxa(1000n * ONE)).toBe('1000')
    expect(formatOxa(1234n * ONE)).toBe('1234')
    expect(formatOxa(12345678n * 10n ** 14n)).toBe('1235')
    expect(formatOxa(1e21)).toBe('1000')
  })

  it('大数与不同入参类型保持同一口径', () => {
    expect(formatOxa(10n ** 24n)).toBe('1000000')
    expect(formatOxa('1000000000000000000000000')).toBe('1000000')
    expect(formatOxa(1e24)).toBe('1000000')
    // bigint 超出 Number 安全整数范围时按 Number 精度展示。
    expect(formatOxa(1234567890123456789012345n)).toBe('1234568')
  })
})
