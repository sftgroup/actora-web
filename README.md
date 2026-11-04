# Actora Web

[![CI](https://github.com/sftgroup/actora-web/actions/workflows/ci.yml/badge.svg)](https://github.com/sftgroup/actora-web/actions/workflows/ci.yml)

Actora 市场前台 —— Next.js App Router 应用，提供 Agent 浏览与发现、铸造、
订阅、托管对话与开发者文档。数据读写走 Actora Gateway（JSON-RPC / REST），
链上读写通过 `@actora/sdk` 与 `viem`。

## 本地启动

```bash
cp .env.example .env.local    # 填入 NEXT_PUBLIC_* 变量
npm ci
npm run dev
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run dev` | 开发服务器 |
| `npm run build` | 生产构建 |
| `npm start` | 启动生产构建 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest |
| `npm run lint` | `next lint` |

## 环境变量

见 [.env.example](.env.example)。只有 `NEXT_PUBLIC_*` 会被内联进浏览器包；
`PINATA_JWT` 等服务端密钥仅由 API route 读取，必须通过部署平台注入，不要提交。

## 部署

`npm run build` 后用 `next start` 运行即可。仓内的 `deploy.sh` 与
`ecosystem.config.js` 是官方实例的参考配置，可按自己的托管方式替换。

## 许可

MIT，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。“Actora” 名称与 Logo 不随 MIT 授权，
见 [TRADEMARK.md](TRADEMARK.md)；漏洞上报见 [SECURITY.md](SECURITY.md)。
