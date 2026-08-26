// abis/A2AProtocol.ts — A2AProtocolRegistry ABI (canonical)
//
// Single source of truth for A2A task creation/query ABIs.
// Consumers MUST import from here instead of defining inline ABIs.

export const A2A_CREATE_TASK_ABI = {
  inputs: [{ name: 'agentId', type: 'uint256' }, { name: 'taskType', type: 'string' }, { name: 'inputData', type: 'string' }],
  name: 'createTask', outputs: [{ name: 'taskId', type: 'uint256' }], stateMutability: 'nonpayable', type: 'function',
} as const

export const A2A_COMPLETE_TASK_ABI = {
  inputs: [{ name: 'taskId', type: 'uint256' }, { name: 'outputData', type: 'string' }, { name: 'status', type: 'uint256' }],
  name: 'completeTask', outputs: [], stateMutability: 'nonpayable', type: 'function',
} as const

// A2ATask struct as declared in A2AProtocolRegistry (10 fields incl. trailing taskHash).
// Header: 0x78e468f9 = keccak256("getTask(uint256)"), but NOTE: viem readContract provides
// selector via inputs, so inputs must stay the call args. Output is a SINGLE struct (tuple);
// the contract ABI encodes `returns (A2ATask memory)` as a tuple, so `outputs` must use
// `components`/`type: 'tuple'`. Flat outputs fail to decode ("Position out of bounds").
export const A2A_TASK_ABI = {
  inputs: [{ name: 'taskId', type: 'uint256' }], name: 'getTask',
  outputs: [{
    type: 'tuple',
    components: [
      { name: 'taskId', type: 'uint256' }, { name: 'agentId', type: 'uint256' }, { name: 'taskType', type: 'string' },
      { name: 'inputData', type: 'string' }, { name: 'outputData', type: 'string' }, { name: 'status', type: 'uint256' },
      { name: 'clientAddress', type: 'address' }, { name: 'createdAt', type: 'uint256' }, { name: 'completedAt', type: 'uint256' },
      { name: 'taskHash', type: 'bytes32' },
    ],
  }], stateMutability: 'view', type: 'function',
} as const

export const A2A_USER_TASKS_ABI = {
  inputs: [{ name: 'user', type: 'address' }], name: 'getUserTasks',
  outputs: [{ name: '', type: 'uint256[]' }], stateMutability: 'view', type: 'function',
} as const
