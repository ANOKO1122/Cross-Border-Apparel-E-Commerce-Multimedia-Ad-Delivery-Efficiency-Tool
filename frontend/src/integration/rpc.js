/**
 * RPC 请求/响应处理
 * 融合平台通过 bridge 向 FB 平台宿主发起数据请求
 */

import { sendToHost, onMessage, MessageTypes } from './bridge'
import { isValidRPCMethod } from './contracts'

const RPC_TIMEOUT_MS = 30000
const pendingRequests = new Map()

/**
 * 发起 RPC 请求到宿主
 * @param {string} method - RPC 方法名（必须在 contracts 中声明）
 * @param {object} params - 请求参数
 * @returns {Promise<object>} 宿主响应 data
 */
export function rpcRequest(method, params = {}) {
  if (!isValidRPCMethod(method)) {
    return Promise.reject(new Error(`不允许的 RPC 方法: ${method}`))
  }

  return new Promise((resolve, reject) => {
    const requestId = `rpc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

    const timer = setTimeout(() => {
      pendingRequests.delete(requestId)
      reject(new Error(`RPC 请求超时: ${method}`))
    }, RPC_TIMEOUT_MS)

    pendingRequests.set(requestId, { resolve, reject, timer })

    try {
      // postMessage 使用 structured clone，不能直接传递 Vue reactive/ref 派生的 Proxy。
      const safeParams = JSON.parse(JSON.stringify(params))
      sendToHost(MessageTypes.RONGHE_RPC_REQUEST, {
        method,
        params: safeParams
      }, requestId)
    } catch (error) {
      clearTimeout(timer)
      pendingRequests.delete(requestId)
      reject(error)
    }
  })
}

// 监听宿主 RPC 响应
onMessage(MessageTypes.HOST_RPC_RESPONSE, (payload, _event, envelope) => {
  const requestId = envelope?.requestId || payload?.requestId
  if (!requestId) return

  const pending = pendingRequests.get(requestId)
  if (!pending) return

  clearTimeout(pending.timer)
  pendingRequests.delete(requestId)

  if (payload?.ok === true) {
    pending.resolve(payload.data)
  } else {
    pending.reject(new Error(payload?.error || 'RPC 请求失败'))
  }
})

/**
 * 取消所有待处理的 RPC 请求
 */
export function cancelAllRPC() {
  pendingRequests.forEach(({ reject, timer }) => {
    clearTimeout(timer)
    reject(new Error('RPC 已取消'))
  })
  pendingRequests.clear()
}
