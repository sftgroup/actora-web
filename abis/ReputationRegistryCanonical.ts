// ---------------------------------------------------------------------------
// 官方 ERC-8004 canonical ReputationRegistry ABI 子集
// ---------------------------------------------------------------------------
// 三链同址（BSC / Ethereum / Base），合约地址唯一来源见
// `lib/contract-addresses.ts` 的 `canonicalReputationRegistryFor()`。
//
// 只收录 P3 用到的成员：
//   - giveFeedback(agentId, value, valueDecimals, tag1, tag2, endpoint,
//                  feedbackURI, feedbackHash)
//   - getSummary(agentId, clientAddresses, tag1, tag2)
//       ⚠️ clientAddresses 为空会 revert；读侧统一走网关 reputation-lens。
//   - getClients(agentId)
//   - readFeedback(agentId, clientAddress, feedbackIndex)
//   - NewFeedback 事件
// ---------------------------------------------------------------------------

import { parseAbi } from 'viem'

export const REPUTATION_REGISTRY_CANONICAL_ABI = parseAbi([
  'function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)',
  'function getSummary(uint256 agentId, address[] clientAddresses, string tag1, string tag2) view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals)',
  'function getClients(uint256 agentId) view returns (address[])',
  'function readFeedback(uint256 agentId, address clientAddress, uint64 feedbackIndex) view returns (int128 value, uint8 valueDecimals, string tag1, string tag2, bool isRevoked)',
  'event NewFeedback(uint256 indexed agentId, address indexed clientAddress, uint64 feedbackIndex, int128 value, uint8 valueDecimals, string indexed indexedTag1, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)',
])
