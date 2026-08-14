/**
 * 融合平台接入 Store
 * 
 * 管理三种运行模式：
 * - standalone:    顶层窗口直接访问，完整原功能，无 FB 联动
 * - pending:       iframe 中等待可信 FB 平台初始化
 * - fb-integrated: 已通过 Origin 校验并收到有效 HOST_INITIALIZE
 */

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { getSessionId } from '@/utils/session'

export const useIntegrationStore = defineStore('integration', () => {
  // ========== 模式状态 ==========
  const mode = ref('standalone') // 'standalone' | 'pending' | 'fb-integrated'
  
  // ========== FB 集成上下文（仅 fb-integrated 模式有效） ==========
  const initialized = ref(false)
  const sessionId = ref('')
  const integrationToken = ref('')  // 只保存在内存，不持久化
  const hostOrigin = ref('')
  const testProductId = ref(null)
  const entryType = ref('')
  const sessionMode = ref('')
  const sourcePage = ref('')
  const batchNameMode = ref('')
  const capabilities = ref([])
  const batchName = ref('')
  const publisher = ref({ id: '', name: '' })
  const shop = ref({ id: '', name: '', domain: '' })
  const adAccount = ref({ id: '', name: '', pixel: '', domain: '' })
  const products = ref([])
  const selectedShop = ref({ id: '', name: '', domain: '' })
  const expiresAt = ref(null)

  // ========== 计算属性 ==========
  const isStandalone = computed(() => mode.value === 'standalone')
  const isPending = computed(() => mode.value === 'pending')
  const isFBIntegrated = computed(() => mode.value === 'fb-integrated')
  const isSpuPublish = computed(() => entryType.value === 'general' && sessionMode.value === 'spu-publish')
  const canCompleteTestSession = computed(() => entryType.value === 'test-new' && capabilities.value.includes('test-completion'))
  const isTokenExpired = computed(() => {
    if (!expiresAt.value) return false
    return Date.now() > new Date(expiresAt.value).getTime()
  })

  // ========== 模式切换 ==========
  
  /**
   * 进入 standalone 模式（顶层窗口直接访问）
   */
  function enterStandalone() {
    mode.value = 'standalone'
    initialized.value = false
    clearIntegrationContext()
  }

  /**
   * 进入 pending 模式（iframe 中等待初始化）
   */
  function enterPending() {
    clearIntegrationContext()
    mode.value = 'pending'
    initialized.value = false
  }

  /**
   * FB 平台初始化成功，进入 fb-integrated 模式
   */
  function applyHostInitialize(payload) {
    if (initialized.value && sessionId.value === payload.sessionId) {
      const incomingExpiry = new Date(payload.expiresAt).getTime()
      const currentExpiry = expiresAt.value ? new Date(expiresAt.value).getTime() : 0
      const tokenRefreshed = !!payload.integrationToken && incomingExpiry > currentExpiry
      if (tokenRefreshed) {
        integrationToken.value = payload.integrationToken
        expiresAt.value = payload.expiresAt
      }
      return { applied: false, duplicate: true, sessionChanged: false, tokenRefreshed }
    }

    const previousSessionId = sessionId.value
    sessionId.value = payload.sessionId || ''
    integrationToken.value = payload.integrationToken || ''
    hostOrigin.value = payload._hostOrigin || ''
    testProductId.value = payload.testProductId || null
    entryType.value = payload.entryType || ''
    sessionMode.value = payload.sessionMode || ''
    sourcePage.value = payload.sourcePage || ''
    batchNameMode.value = payload.batchNameMode || ''
    capabilities.value = Array.isArray(payload.capabilities) ? payload.capabilities : []
    batchName.value = payload.batchName || ''
    publisher.value = payload.publisher || { id: '', name: '' }
    shop.value = payload.shop || { id: '', name: '', domain: '' }
    adAccount.value = payload.adAccount || { id: '', name: '', pixel: '', domain: '' }
    products.value = payload.products || []
    selectedShop.value = { id: '', name: '', domain: '' }
    expiresAt.value = payload.expiresAt || null

    mode.value = 'fb-integrated'
    initialized.value = true
    
    console.log('[Integration] FB 集成模式已激活:', {
      sessionId: sessionId.value,
      testProductId: testProductId.value,
      sessionMode: sessionMode.value,
      publisher: publisher.value.name,
      productsCount: products.value.length
    })

    return {
      applied: true,
      duplicate: false,
      sessionChanged: !!previousSessionId && previousSessionId !== sessionId.value,
      tokenRefreshed: false
    }
  }

  /**
   * 更新集成令牌（心跳换发）
   */
  function refreshToken(newToken, newExpiresAt) {
    if (!newExpiresAt || new Date(newExpiresAt).getTime() <= Date.now()) {
      console.warn('[Integration] 忽略已过期的令牌刷新')
      return
    }
    // 防止乱序：不接受比当前更早到期的令牌
    if (expiresAt.value && new Date(newExpiresAt).getTime() < new Date(expiresAt.value).getTime()) {
      console.warn('[Integration] 忽略乱序令牌刷新')
      return
    }
    integrationToken.value = newToken
    expiresAt.value = newExpiresAt
    console.log('[Integration] 令牌已刷新')
  }

  /**
   * 清理集成上下文
   */
  function clearIntegrationContext() {
    sessionId.value = ''
    integrationToken.value = ''
    hostOrigin.value = ''
    testProductId.value = null
    entryType.value = ''
    sessionMode.value = ''
    sourcePage.value = ''
    batchNameMode.value = ''
    capabilities.value = []
    batchName.value = ''
    publisher.value = { id: '', name: '' }
    shop.value = { id: '', name: '', domain: '' }
    adAccount.value = { id: '', name: '', pixel: '', domain: '' }
    products.value = []
    selectedShop.value = { id: '', name: '', domain: '' }
    expiresAt.value = null
  }

  function setSelectedShop(nextShop) {
    selectedShop.value = nextShop
      ? {
          id: String(nextShop.shopId || nextShop.id || ''),
          name: String(nextShop.name || ''),
          domain: String(nextShop.shopDomain || nextShop.domain || '')
        }
      : { id: '', name: '', domain: '' }
  }

  function setAdAccount(nextAccount) {
    adAccount.value = nextAccount || { id: '', name: '', pixel: '', domain: '' }
  }

  /**
   * 获取当前会话 ID（兼容独立模式和集成模式）
   */
  function getEffectiveSessionId() {
    if (mode.value === 'fb-integrated' && sessionId.value) {
      return sessionId.value
    }
    return getSessionId()
  }

  function hasCapability(capability) {
    return capabilities.value.includes(capability)
  }

  return {
    mode,
    initialized,
    sessionId,
    integrationToken,
    hostOrigin,
    testProductId,
    entryType,
    sessionMode,
    sourcePage,
    batchNameMode,
    capabilities,
    batchName,
    publisher,
    shop,
    adAccount,
    products,
    selectedShop,
    expiresAt,
    isStandalone,
    isPending,
    isFBIntegrated,
    isSpuPublish,
    canCompleteTestSession,
    isTokenExpired,
    enterStandalone,
    enterPending,
    applyHostInitialize,
    refreshToken,
    clearIntegrationContext,
    setSelectedShop,
    setAdAccount,
    getEffectiveSessionId,
    hasCapability
  }
})
