/**
 * 融合平台 ↔ FB 平台 postMessage bridge
 * 
 * 只接受配置中 FB 平台 Origin 的消息，发送时也必须指定精确 Origin。
 * 所有窗口消息统一经过此 bridge，页面组件不得各自添加不校验 Origin 的消息处理器。
 */

const CHANNEL = 'fb-auto.ronghe'
const PROTOCOL_VERSION = '1.0'
let bridgeInitialized = false
let bridgeMessageHandler = null
let trustedHostOrigin = ''

/** @type {string[]} 允许的宿主 Origin 列表 */
function getAllowedOrigins() {
  const origins = []
  // 生产环境
  if (import.meta.env.VITE_HOST_ORIGIN) {
    origins.push(import.meta.env.VITE_HOST_ORIGIN)
  }
  // 联调模式
  if (import.meta.env.VITE_INTEGRATION_DEV_MODE === 'true') {
    origins.push('http://localhost:5173')
    origins.push('http://127.0.0.1:5173')
  }
  return origins
}

/**
 * 校验消息是否来自可信宿主
 */
function isTrustedOrigin(event) {
  if (event.source !== window.parent) return false
  return getAllowedOrigins().includes(event.origin)
}

/**
 * 校验消息信封格式
 */
function isValidEnvelope(data) {
  return (
    data &&
    data.channel === CHANNEL &&
    data.version === PROTOCOL_VERSION &&
    typeof data.type === 'string' &&
    data.type.length > 0
  )
}

// ========== 消息监听 ==========
const listeners = new Map()

/**
 * 注册消息处理器
 * @param {string} type - 消息类型
 * @param {function} handler - 处理函数 (payload, event) => void
 */
export function onMessage(type, handler) {
  if (!listeners.has(type)) {
    listeners.set(type, new Set())
  }
  listeners.get(type).add(handler)
  return () => listeners.get(type)?.delete(handler)
}

/**
 * 发送消息到宿主
 * @param {string} type - 消息类型
 * @param {object} payload - 消息体
 */
export function sendToHost(type, payload = {}, requestId = generateRequestId()) {
  const origins = getAllowedOrigins()
  let referrerOrigin = ''
  try {
    referrerOrigin = document.referrer ? new URL(document.referrer).origin : ''
  } catch { /* ignore invalid referrer */ }
  const targetOrigin = trustedHostOrigin || (origins.includes(referrerOrigin) ? referrerOrigin : origins[0])
  if (!targetOrigin) {
    throw new Error('VITE_HOST_ORIGIN 未配置，拒绝发送跨窗口消息')
  }

  const envelope = {
    channel: CHANNEL,
    version: PROTOCOL_VERSION,
    type,
    requestId,
    timestamp: Date.now(),
    payload
  }
  
  window.parent.postMessage(envelope, targetOrigin)
  return requestId
}

let reqCounter = 0
function generateRequestId() {
  return `r${++reqCounter}_${Date.now().toString(36)}`
}

/**
 * 初始化 bridge，开始监听宿主消息
 */
export function initBridge() {
  if (bridgeInitialized) return

  bridgeMessageHandler = (event) => {
    if (!isTrustedOrigin(event)) return
    trustedHostOrigin = event.origin

    const data = event.data
    if (!isValidEnvelope(data)) return

    const handlers = listeners.get(data.type)
    if (handlers) {
      handlers.forEach(fn => {
        try {
          Promise.resolve(fn(data.payload, event, data)).catch(err => {
            console.error(`[Bridge] 异步处理 ${data.type} 时出错:`, err)
          })
        } catch (err) {
          console.error(`[Bridge] 处理 ${data.type} 时出错:`, err)
        }
      })
    }
  }

  window.addEventListener('message', bridgeMessageHandler)
  bridgeInitialized = true

  console.log('[Bridge] 已初始化，允许的 Origins:', getAllowedOrigins())
  console.log('[Bridge] 环境:', { isIframe: isIframeEmbedded(), href: window.location.href })
}

export function destroyBridge() {
  if (bridgeMessageHandler) {
    window.removeEventListener('message', bridgeMessageHandler)
  }
  bridgeMessageHandler = null
  bridgeInitialized = false
  trustedHostOrigin = ''
}

/**
 * 当前是否为 iframe 嵌入环境
 */
export function isIframeEmbedded() {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

/**
 * 通知宿主：融合平台已就绪
 */
export function sendReady() {
  sendToHost('RONGHE_READY', {
    ready: true,
    modes: ['standard', 'carousel', 'stitch_sync']
  })
}

/**
 * 通知宿主：指定会话已完成初始化和资源 Cookie bootstrap。
 */
export function sendInitialized(sessionId) {
  sendToHost('RONGHE_INITIALIZED', {
    initialized: true,
    sessionId
  })
}

/**
 * 通知宿主：页面高度变化
 */
export function sendHeightChanged(height) {
  sendToHost('RONGHE_HEIGHT_CHANGED', { height })
}

export const MessageTypes = {
  RONGHE_READY: 'RONGHE_READY',
  RONGHE_INITIALIZED: 'RONGHE_INITIALIZED',
  HOST_INITIALIZE: 'HOST_INITIALIZE',
  HOST_NAVIGATE: 'HOST_NAVIGATE',
  HOST_TOKEN_REFRESHED: 'HOST_TOKEN_REFRESHED',
  RONGHE_RPC_REQUEST: 'RONGHE_RPC_REQUEST',
  HOST_RPC_RESPONSE: 'HOST_RPC_RESPONSE',
  RONGHE_DOWNLOAD_SUCCEEDED: 'RONGHE_DOWNLOAD_SUCCEEDED',
  RONGHE_HEIGHT_CHANGED: 'RONGHE_HEIGHT_CHANGED',
  HOST_SESSION_COMPLETED: 'HOST_SESSION_COMPLETED',
  HOST_SESSION_ERROR: 'HOST_SESSION_ERROR'
}
