// 服务端专用 i18next 实例：不引入 react-i18next。
// 原因：Route Handler 运行在 react-server 条件层，react 的该导出不含 createContext；
// 若经 @/lib/i18n 间接引入 react-i18next（模块顶层调用 React.createContext）会导致构建期
// `(0, e.createContext) is not a function`。此处仅用 i18next 核心 + 内联资源。
import i18next from 'i18next'
import enTranslation from './en.json'
import zhHantTranslation from './zh-Hant.json'
import zhCNTranslation from './zh-CN.json'

const resources = {
  en: { translation: enTranslation },
  'zh-Hant': { translation: zhHantTranslation },
  'zh-CN': { translation: zhCNTranslation },
}

const i18n = i18next.createInstance()
i18n.init({
  resources,
  fallbackLng: 'en',
  // 与服务端渲染口径一致：服务端输出固定英文。
  lng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
