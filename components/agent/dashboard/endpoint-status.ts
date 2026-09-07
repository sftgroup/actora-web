// components/agent/dashboard/endpoint-status.ts
// R7 拆分：端点健康检查逻辑（纯函数，不依赖组件状态）。
// 返回稳定的技术状态码（'running' / 'connection_failed' / ...），
// 由展示组件（EndpointManager / EndpointCard）映射为本地化文案。
import type { Endpoint } from '../hooks/useMultiEndpoint'

export const checkEndpointStatus = async (endpoint: Endpoint): Promise<string> => {
  if (!endpoint.isActive) {
    return 'inactive'
  }

  try {
    switch (endpoint.protocol.toUpperCase()) {
      case 'HTTP':
      case 'HTTPS':
        return await checkHttpEndpoint(endpoint.url)
      case 'WEBSOCKET':
        return await checkWebSocketEndpoint(endpoint.url)
      case 'GRPC':
        return await checkGrpcEndpoint(endpoint.url)
      case 'IPFS':
        return await checkIpfsEndpoint(endpoint.url)
      default:
        return 'untested'
    }
  } catch (error) {
    console.error(`Endpoint ${endpoint.endpointId} status check failed:`, error)
    return 'check_failed'
  }
}

export const checkHttpEndpoint = async (url: string): Promise<string> => {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      headers: {
        'User-Agent': 'AI-Agent-Endpoint-Manager/1.0'
      }
    })

    clearTimeout(timeoutId)

    if (response.ok) {
      return 'running'
    } else {
      return `HTTP ${response.status}`
    }
  } catch (error: any) {
    if (error.name === 'AbortError') {
      return 'request_timeout'
    }
    return 'connection_failed'
  }
}

export const checkWebSocketEndpoint = async (url: string): Promise<string> => {
  return new Promise((resolve) => {
    try {
      const ws = new WebSocket(url)
      let resolved = false

      const timeoutId = setTimeout(() => {
        if (!resolved) {
          ws.close()
          resolve('connection_timeout')
        }
      }, 5000)

      ws.onopen = () => {
        resolved = true
        clearTimeout(timeoutId)
        ws.close()
        resolve('running')
      }

      ws.onerror = () => {
        resolved = true
        clearTimeout(timeoutId)
        resolve('connection_failed')
      }

      ws.onclose = () => {
        if (!resolved) {
          resolved = true
          clearTimeout(timeoutId)
          resolve('connection_closed')
        }
      }
    } catch (error) {
      resolve('connection_failed')
    }
  })
}

export const checkGrpcEndpoint = async (url: string): Promise<string> => {
  return 'untested'
}

export const checkIpfsEndpoint = async (url: string): Promise<string> => {
  try {
    const testUrl = url.replace(/\/ipfs\/[^/]+$/, '/ipfs/QmUNLLsPACCz1vLxQVkXqqLX5R1X345qqfHbsf67hvA3Nn')
    const response = await fetch(testUrl, { method: 'HEAD' })
    return response.ok ? 'running' : 'connection_failed'
  } catch (error) {
    return 'connection_failed'
  }
}
