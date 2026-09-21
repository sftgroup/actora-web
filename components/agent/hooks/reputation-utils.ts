// components/agent/hooks/reputation-utils.ts
// P5 拆分：useReputation 的注册表地址常量与 bytes32 编解码纯工具（无 React 状态、无副作用）。
import { validateAddress } from './contract-address'

export const REPUTATION_REGISTRY_ADDRESS = validateAddress(process.env.NEXT_PUBLIC_REPUTATION_REGISTRY_ADDRESS)

// 字符串转 bytes32 辅助函数
export const stringToBytes32 = (str: string): `0x${string}` => {
  const hex = Buffer.from(str.padEnd(32, '\0')).toString('hex')
  return `0x${hex}` as `0x${string}`
}

// bytes32 转字符串辅助函数
export const bytes32ToString = (bytes32: `0x${string}`): string => {
  return Buffer.from(bytes32.slice(2), 'hex').toString('utf8').replace(/\0+$/, '')
}
