#!/bin/bash
# ---------------------------------------------------------------------------
# Actora 前端部署入口
# ---------------------------------------------------------------------------
# 实际流程全在 gateway/deploy/fe_deploy.py（与网关部署脚本同目录、同一套凭证约定）：
#   生产 pull → 构建机（ACTORA_BUILD_HOST，当前 .114）同步源码 + next build
#   → .next 回传（剔 cache）→ pm2 重启
#
# 为什么不在本机/生产机构建：
#   - 生产机仅 3.6 GiB 内存，2026-09-19 有 next build OOM 事故前科（DEPLOYMENT.md §3.1）；
#   - NEXT_PUBLIC_* 构建期内联，构建机与生产的 .env.production 必须一致
#     （脚本会在部署前校验两边 sha256）。
#
# 历史版本（standalone + PORT=8004 + nohup node .next/standalone/server.js）已失真：
#   生产实际是 pm2 `actora-frontend` → `npx next start -p 3100 -H 127.0.0.1`。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/gateway/deploy/.env.deploy"

# 公开分发镜像（actora-web）不含部署件 gateway/deploy/；部署仅在私有主仓执行。
if [ ! -f "$ROOT/gateway/deploy/fe_deploy.py" ]; then
  echo "!! 本仓为公开分发镜像，不含部署件 gateway/deploy/fe_deploy.py。" >&2
  echo "!! 部署请在私有主仓 frontend/ 目录执行 npm run deploy（需 .env.deploy 生产凭据）。" >&2
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "!! 缺少 $ENV_FILE（生产/构建机凭据，已 gitignore）" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

exec python3 "$ROOT/gateway/deploy/fe_deploy.py" "$@"
