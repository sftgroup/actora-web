// lib/ipfs.ts
// IPFS 工具函数 — 统一走服务端代理路由（app/api/ipfs/upload-json、app/api/ipfs/upload）。
// Pinata JWT 由服务端持有（PINATA_JWT），浏览器端不再接触任何密钥。

import i18n from '@/lib/i18n'

export interface IpfsUploadResponse {
  IpfsHash: string
  PinSize: number
  Timestamp: string
}

const UPLOAD_JSON_URL = '/api/ipfs/upload-json'
const UPLOAD_FILE_URL = '/api/ipfs/upload'

async function parseUpload(res: Response): Promise<string> {
  if (!res.ok) {
    let msg = i18n.t('ipfs.uploadFailed', { status: res.status })
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) msg = body.error
    } catch { /* non-JSON */ }
    throw new Error(msg)
  }
  const data = (await res.json()) as IpfsUploadResponse
  if (!data.IpfsHash) throw new Error(i18n.t('ipfs.missingCid'))
  return data.IpfsHash
}

/**
 * 上传文件到 IPFS（经服务端代理，含大小/类型校验）。
 * @returns CID
 */
export async function uploadToIPFS(file: File): Promise<string> {
  if (!isValidFileSize(file)) throw new Error(i18n.t('ipfs.fileTooLarge', { size: file.size }))
  if (!isValidFileType(file)) throw new Error(i18n.t('ipfs.unsupportedFileType', { type: file.type }))

  const formData = new FormData()
  formData.append('file', file)
  const res = await fetch(UPLOAD_FILE_URL, { method: 'POST', body: formData })
  return parseUpload(res)
}

/**
 * 上传 JSON 数据到 IPFS（经服务端代理）。
 * @returns CID
 */
export async function uploadJSONToIPFS(metadata: unknown): Promise<string> {
  const res = await fetch(UPLOAD_JSON_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  })
  return parseUpload(res)
}

/**
 * 测试服务端 IPFS 代理（真实上传一个小 JSON，验证 PINATA_JWT 已配置）。
 */
export async function testPinataConnection(): Promise<{ success: boolean; message: string }> {
  try {
    const cid = await uploadJSONToIPFS({ test: 'connection', ts: Date.now() })
    return { success: true, message: i18n.t('ipfs.proxyOk', { cid }) }
  } catch (error) {
    return { success: false, message: i18n.t('ipfs.proxyError', { error: error instanceof Error ? error.message : i18n.t('ipfs.unknownError') }) }
  }
}

/**
 * 构建IPFS URL
 */
export function getIPFSUrl(cid: string): string {
  const gateway = process.env.NEXT_PUBLIC_GATEWAY_URL || process.env.NEXT_PUBLIC_IPFS_GATEWAY || 'https://gateway.pinata.cloud'
  return `${gateway}/ipfs/${cid}`
}

/**
 * 获取文件大小限制
 */
export function getFileSizeLimit(): number {
  return 100 * 1024 * 1024 // 100MB
}

/**
 * 验证文件类型
 */
export function isValidFileType(file: File, allowedTypes: string[] = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']): boolean {
  return allowedTypes.includes(file.type)
}

/**
 * 验证文件大小
 */
export function isValidFileSize(file: File, maxSize: number = getFileSizeLimit()): boolean {
  return file.size <= maxSize
}
