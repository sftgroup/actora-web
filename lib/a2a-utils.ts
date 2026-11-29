// ---------------------------------------------------------------------------
// Actora — A2A 链上读取用的公共 viem client
// ---------------------------------------------------------------------------
// 用户 Dashboard 读取链上 A2A 任务视图时复用。
// ---------------------------------------------------------------------------

import { createPublicClient, http } from 'viem'
import { bscChain } from '@/lib/wagmi/config'

export const publicClient = createPublicClient({ chain: bscChain, transport: http() })
