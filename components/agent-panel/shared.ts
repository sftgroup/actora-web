/** Agent 面板（C-5）共享工具。 */

export const fmtDate = (iso: string | null) => iso ? new Date(iso).toLocaleString() : '—'

export type AgentNameFn = (id: number | null) => string
