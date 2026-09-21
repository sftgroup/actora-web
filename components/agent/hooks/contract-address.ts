// ---------------------------------------------------------------------------
// Shared contract-address validation for all agent hooks. Env vars are
// validated at module load and fall back to address(0) so the app never
// crashes on a misconfigured RPC / missing NEXT_PUBLIC_* address.
// ---------------------------------------------------------------------------

// ZERO_ADDRESS 单一真源在 @/lib/contract-addresses，此处仅转出（历史 import 路径保持不变）。
import { ZERO_ADDRESS } from '@/lib/contract-addresses'

export { ZERO_ADDRESS }

export function validateAddress(address: string | undefined): `0x${string}` {
  if (!address || !address.startsWith('0x') || address.length !== 42) {
    console.error('Invalid contract address:', address)
    return ZERO_ADDRESS
  }
  return address as `0x${string}`
}
