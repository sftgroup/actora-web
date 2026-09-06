// ---------------------------------------------------------------------------
// Actora — useContractTx Hook
// ---------------------------------------------------------------------------
// 统一的合约交易确认状态机。替代各 hook / 组件内重复的
//   useState<transactionHash> + useWaitForTransactionReceipt
// 用法：
//   const { transactionHash, setTransactionHash, isConfirming, isConfirmed, receipt } =
//     useContractTx()
// 各调用方按需自行监听 isConfirmed 触发 refetch（行为保持各自不变）。
// ---------------------------------------------------------------------------
'use client'

import { useState } from 'react'
import { useWaitForTransactionReceipt } from 'wagmi'
import type { Hex } from 'viem'

export function useContractTx() {
  const [transactionHash, setTransactionHash] = useState<Hex | undefined>()
  const {
    isLoading: isConfirming,
    isSuccess: isConfirmed,
    data: receipt,
  } = useWaitForTransactionReceipt({ hash: transactionHash })

  return { transactionHash, setTransactionHash, isConfirming, isConfirmed, receipt }
}
