/** Agent 面板（C-5）共享工具。 */

import { formatDateTime } from '@/lib/format'

export const fmtDate = formatDateTime

export type AgentNameFn = (id: number | null) => string
