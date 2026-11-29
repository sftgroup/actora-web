module.exports = {
  // 生产 PM2 进程定义（与生产机实际运行的配置对齐）。
  //
  // 权威说明见 DEPLOYMENT.md §2.2（服务托管）/ §3.1（前端部署）。
  // 生产实际启动形式（2026-09-19 加固后，`pm2 describe actora-frontend` 实测）：
  //   pm2 start /usr/bin/bash --name actora-frontend \
  //     --cwd /home/<user>/<repo>/frontend --max-memory-restart 600M \
  //     -- -c 'npx next start -p 3100 -H 127.0.0.1'
  //
  // 历史命名已废弃：应用名 erc8000-platform（现为 actora-frontend）、端口 3000（现为 3100）。
  // 端口只绑 127.0.0.1，公网入口是 nginx 443 → 127.0.0.1:3100。
  //
  // 用途：需要**重建**前端进程时作为声明式定义（日常部署走 gateway/deploy/fe_deploy.py，
  // 它只做 .next 替换 + `pm2 restart`，不需要本文件）。重建请优先按上面那条 CLI 执行。
  apps: [
    {
      name: 'actora-frontend',
      script: '/usr/bin/bash',
      args: '-c "npx next start -p 3100 -H 127.0.0.1"',
      cwd: '/home/<user>/<repo>/frontend',
      instances: 1,
      exec_mode: 'fork',
      // 基线内存 ~86 MB；600 MB 上限用于防 next-server 失控（DEPLOYMENT.md §2.2）
      max_memory_restart: '600M',
      env: { NODE_ENV: 'production' },
      error_file: '/home/ubuntu/.pm2/logs/actora-frontend-error.log',
      out_file: '/home/ubuntu/.pm2/logs/actora-frontend-out.log',
      time: true,
    },
  ],
}
