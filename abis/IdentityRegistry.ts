// ERC-8004 canonical IdentityRegistry（0x8004A169FB4a3325136EB29fA0ceB6D2e539a432，三链同址）
// register 三个重载全部 nonpayable、零费用；合约是标准 ERC-721（非 Enumerable），
// 因此没有 getAgentsByOwner / getCurrentAgentId / agentExists —— 自有 Agent 列表改由
// 网关（/api/v1/agents?owner=）提供，存在性判断用 ownerOf。
export const IDENTITY_REGISTRY_ABI = [
  // 注册函数 - 三个重载版本
  {
    name: 'register',
    type: 'function',
    inputs: [],
    outputs: [{ name: 'agentId', type: 'uint256' }],
    stateMutability: 'nonpayable'
  },
  {
    name: 'register',
    type: 'function',
    inputs: [{ name: 'agentURI', type: 'string' }],
    outputs: [{ name: 'agentId', type: 'uint256' }],
    stateMutability: 'nonpayable'
  },
  {
    // canonical ERC-8004 的带元数据注册重载（旧自研合约的 registerWithMetadata 已废弃）
    name: 'register',
    type: 'function',
    inputs: [
      { name: 'agentURI', type: 'string' },
      {
        name: 'metadata',
        type: 'tuple[]',
        components: [
          { name: 'metadataKey', type: 'string' },
          { name: 'metadataValue', type: 'bytes' }
        ]
      }
    ],
    outputs: [{ name: 'agentId', type: 'uint256' }],
    stateMutability: 'nonpayable'
  },

  // ERC-721 查询（不存在的 token 会 revert）
  {
    name: 'ownerOf',
    type: 'function',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view'
  },
  {
    name: 'balanceOf',
    type: 'function',
    inputs: [{ name: 'owner', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view'
  },

  // 元数据函数
  {
    name: 'setMetadata',
    type: 'function',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'metadataKey', type: 'string' },
      { name: 'metadataValue', type: 'bytes' }
    ],
    outputs: [],
    stateMutability: 'nonpayable'
  },
  {
    name: 'getMetadata',
    type: 'function',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'metadataKey', type: 'string' }
    ],
    outputs: [{ name: '', type: 'bytes' }],
    stateMutability: 'view'
  },

  // 事件定义（canonical）
  {
    name: 'Registered',
    type: 'event',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'agentURI', type: 'string', indexed: false },
      { name: 'owner', type: 'address', indexed: true }
    ]
  },
  {
    name: 'MetadataSet',
    type: 'event',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'indexedMetadataKey', type: 'string', indexed: true },
      { name: 'metadataKey', type: 'string', indexed: false },
      { name: 'metadataValue', type: 'bytes', indexed: false }
    ]
  }
];
