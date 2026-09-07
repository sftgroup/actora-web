'use client'

import { usePocketxWallet } from '@/hooks/usePocketxWallet'
import { PocketxWalletBadge, PocketxWalletConnect } from '@/components/wallet/PocketxWalletConnect'

export function WalletConnect() {
  const pocketx = usePocketxWallet()

  // MPC 邮箱钱包已连接 → 显示会话徽标
  if (pocketx.isConnected) {
    return <PocketxWalletBadge />
  }

  // 未连接 → 仅提供 MPC 邮箱登录（不提供注入型浏览器钱包方案）
  return <PocketxWalletConnect variant="primary" />
}
