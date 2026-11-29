import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'

// ESLint 9 flat config。Next 16 已移除 `next lint`，改用 ESLint CLI（见 package.json scripts.lint）。
// eslint-config-next/core-web-vitals 直接导出 flat config 数组，含 Next/React/TS/import/a11y 规则与全局 ignores。
export default [
  ...nextCoreWebVitals,
  {
    ignores: ['coverage/**', 'playwright-report/**', 'next.config.js'],
  },
  {
    // eslint-config-next 16 引入 eslint-plugin-react-hooks v7 的 React Compiler 规则，
    // 这些规则在旧 core-web-vitals 中不存在。本 PR 仅做 Next 16 升级，不在此顺带重构既有
    // 状态/副作用写法；先降级为 warning 保持与旧规则集同等严重度，后续单独立项收敛。
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
]
