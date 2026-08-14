/**
 * 融合平台统一 API 请求层
 * 
 * - 独立模式：仅使用原有 x-session-id，不附加任何 Authorization
 * - FB 集成模式：附加 Authorization: Bearer <integrationToken> + x-session-id
 */

import axios from 'axios'
import { getSessionId } from '@/utils/session'
import { useIntegrationStore } from '@/stores/integration'

const api = axios.create({
  baseURL: '/'
})

export function getIntegratedRequestHeaders(extra = {}) {
  const headers = { ...extra, 'x-session-id': getSessionId() }
  const integrationStore = useIntegrationStore()

  if (!integrationStore.isFBIntegrated) return headers
  if (!integrationStore.sessionId || !integrationStore.integrationToken) {
    throw new Error('FB 集成会话缺少 sessionId 或 integrationToken')
  }

  headers['x-session-id'] = integrationStore.sessionId
  headers.Authorization = `Bearer ${integrationStore.integrationToken}`
  return headers
}

export function getSessionRequestHeaders(extra = {}) {
  return getIntegratedRequestHeaders(extra)
}

/**
 * 请求拦截器：附加认证头
 */
api.interceptors.request.use((config) => {
  Object.assign(config.headers, getSessionRequestHeaders())
  return config
}, (error) => Promise.reject(error))

export function bootstrapIntegrationSession() {
  return api.post('/api/integration/bootstrap')
}

export default api
