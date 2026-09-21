// components/agent/hooks/agent-registry-utils.ts
// P5 拆分：useAgentRegistry 的 bytes <-> 字符串纯转换工具（无 React 状态、无副作用）。

// bytes 到字符串转换工具函数
export const bytesToString = (bytes: `0x${string}`): string => {
  try {
    return Buffer.from(bytes.slice(2), 'hex').toString('utf8')
  } catch (err) {
    console.error('Error converting bytes to string:', err)
    return ''
  }
}

// 字符串到 bytes 转换工具函数
export const stringToBytes = (value: string): `0x${string}` => {
  try {
    return `0x${Buffer.from(value, 'utf8').toString('hex')}` as `0x${string}`
  } catch (err) {
    console.error('Error converting string to bytes:', err)
    return '0x' as `0x${string}`
  }
}
