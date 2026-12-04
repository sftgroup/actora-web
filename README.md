# Actora Web

[![CI](https://github.com/sftgroup/actora-web/actions/workflows/ci.yml/badge.svg)](https://github.com/sftgroup/actora-web/actions/workflows/ci.yml)

Actora 开发者门户 —— Next.js App Router 应用，提供 Agent 浏览与发现、铸造、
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

本仓是**公开分发镜像**，只负责构建产物：

```bash
npm ci
npm run build     # 产出 .next/
npm start         # 以生产模式启动（或自行用 pm2 / 容器托管）
```

`npm run deploy` 与 `npm run prod*` 属于官方私有主仓的部署链路（依赖私有的
`gateway/deploy/` 与 `ecosystem.config.js`，不随本仓分发），在本仓执行会明确报错退出。
自建部署请直接用上面的 `next build` + `next start`，按自己的托管方式配置。

### 发布契约（只读消费）
主仓是唯一发布编排点：CI 预检产出不可变制品 `build-cache/actora/fe-<sha12>.tgz`
（首层 `.next/`），生产用 `fe_deploy.py --from-artifact` 复用该制品，不在生产机重复构建。
发布/部署凭据只在私有主仓。本仓可自行构建 `.next` 用于自建部署，但**官方发布与部署只在私有主仓**。

## 许可

MIT，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。“Actora” 名称与 Logo 不随 MIT 授权，
见 [TRADEMARK.md](TRADEMARK.md)；漏洞上报见 [SECURITY.md](SECURITY.md)。
