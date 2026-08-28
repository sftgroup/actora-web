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

// ---------------------------------------------------------------------------
// Agent card lifecycle + skill registry ABIs. Ported from the previous inline
// ABI in useA2AProtocol.ts so @/abis/A2AProtocol is the single source of truth
// for A2A ABI definitions.
// ---------------------------------------------------------------------------

export const A2A_CREATE_AGENT_CARD_ABI = {
  name: 'createAgentCard',
  type: 'function',
  inputs: [
    { name: 'agentId', type: 'uint256' },
    { name: 'name', type: 'string' },
    { name: 'description', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'capabilities', type: 'string[]' },
    { name: 'supportedTasks', type: 'string[]' },
    { name: 'communicationProtocol', type: 'string' },
    { name: 'authenticationMethod', type: 'string' },
    { name: 'cardURI', type: 'string' }
  ],
  outputs: [{ name: 'cardId', type: 'uint256' }],
  stateMutability: 'nonpayable'
} as const

export const A2A_GET_AGENT_CARD_ABI = {
  name: 'getAgentCard',
  type: 'function',
  inputs: [{ name: 'agentId', type: 'uint256' }],
  outputs: [
    {
      name: '',
      type: 'tuple',
      components: [
        { name: 'cardId', type: 'uint256' },
        { name: 'agentId', type: 'uint256' },
        { name: 'name', type: 'string' },
        { name: 'description', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'capabilities', type: 'string[]' },
        { name: 'supportedTasks', type: 'string[]' },
        { name: 'communicationProtocol', type: 'string' },
        { name: 'authenticationMethod', type: 'string' },
        { name: 'cardURI', type: 'string' },
        { name: 'isActive', type: 'bool' },
        { name: 'createdAt', type: 'uint256' },
        { name: 'updatedAt', type: 'uint256' },
        { name: 'createdBy', type: 'address' }
      ]
    }
  ],
  stateMutability: 'view'
} as const

export const A2A_REGISTER_SKILL_ABI = {
  name: 'registerSkill',
  type: 'function',
  inputs: [
    { name: 'name', type: 'string' },
    { name: 'description', type: 'string' },
    { name: 'inputSchema', type: 'string' },
    { name: 'outputSchema', type: 'string' },
    { name: 'requiredCapabilities', type: 'string[]' },
    { name: 'complexity', type: 'uint256' }
  ],
  outputs: [{ name: 'skillId', type: 'uint256' }],
  stateMutability: 'nonpayable'
} as const

export const A2A_ADD_AGENT_SKILL_ABI = {
  name: 'addAgentSkill',
  type: 'function',
  inputs: [
    { name: 'agentId', type: 'uint256' },
    { name: 'skillId', type: 'uint256' },
    { name: 'skillEndpoint', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'price', type: 'uint256' },
    { name: 'priceToken', type: 'address' }
  ],
  outputs: [],
  stateMutability: 'nonpayable'
} as const

export const A2A_GET_AGENT_SKILLS_ABI = {
  name: 'getAgentSkills',
  type: 'function',
  inputs: [{ name: 'agentId', type: 'uint256' }],
  outputs: [
    {
      name: '',
      type: 'tuple[]',
      components: [
        { name: 'agentId', type: 'uint256' },
        { name: 'skillId', type: 'uint256' },
        { name: 'skillEndpoint', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'price', type: 'uint256' },
        { name: 'priceToken', type: 'address' },
        { name: 'isActive', type: 'bool' },
        { name: 'registeredAt', type: 'uint256' }
      ]
    }
  ],
  stateMutability: 'view'
} as const

export const A2A_GET_ALL_SKILLS_ABI = {
  name: 'getAllSkills',
  type: 'function',
  inputs: [],
  outputs: [
    {
      name: '',
      type: 'tuple[]',
      components: [
        { name: 'skillId', type: 'uint256' },
        { name: 'name', type: 'string' },
        { name: 'description', type: 'string' },
        { name: 'inputSchema', type: 'string' },
        { name: 'outputSchema', type: 'string' },
        { name: 'requiredCapabilities', type: 'string[]' },
        { name: 'complexity', type: 'uint256' },
        { name: 'isActive', type: 'bool' },
        { name: 'createdAt', type: 'uint256' }
      ]
    }
  ],
  stateMutability: 'view'
} as const
