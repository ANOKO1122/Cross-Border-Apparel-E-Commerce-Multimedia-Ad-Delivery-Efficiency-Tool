<template>
  <div id="app" :class="{ 'embed-mode': isEmbedMode }">
    <div class="layout-container">
      <!-- 左侧导航栏 -->
      <aside class="sidebar" v-if="!isEmbedMode">
        <!-- Logo -->
        <div class="sidebar-brand">
          <span class="brand-icon">◆</span>
          <span class="brand-text">融合平台</span>
        </div>

        <!-- 菜单 -->
        <nav class="sidebar-nav">
          <template v-for="item in menuItems" :key="item.key">
            <!-- 无子菜单 -->
            <div
              v-if="!item.children"
              class="nav-item"
              :class="{ active: activeIndex === item.key }"
              @click="handleSelect(item.key, item.route, item.mode)"
            >
              <el-icon class="nav-icon"><component :is="item.icon" /></el-icon>
              <span class="nav-label">{{ item.label }}</span>
            </div>
            <!-- 有子菜单：父级按钮 + 子项始终可见 -->
            <template v-else>
              <div
                class="nav-item nav-group"
                :class="{ active: activeIndex === item.key }"
                @click="handleSelect(item.key, item.route)"
              >
                <el-icon class="nav-icon"><component :is="item.icon" /></el-icon>
                <span class="nav-label">{{ item.label }}</span>
              </div>
              <div class="nav-submenu">
                <div
                  v-for="child in item.children"
                  :key="child.key"
                  class="nav-subitem"
                  :class="{ active: activeIndex === child.key }"
                  @click="handleSubSelect(child)"
                >
                  <span class="nav-label">{{ child.label }}</span>
                </div>
              </div>
            </template>
          </template>
        </nav>

        <!-- 底部版本号 -->
        <div class="sidebar-footer">
          <span class="version-text">v1.0</span>
        </div>
      </aside>

      <!-- 主要内容区域 -->
      <main class="main-content" :class="{ 'full-width': isEmbedMode }">
        <div v-if="integrationStore.isPending" class="integration-pending">
          正在验证 FB 平台接入会话...
        </div>
        <router-view v-else />
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  TrendCharts,
  VideoCamera,
  PictureFilled
} from '@element-plus/icons-vue'
import { initBridge, destroyBridge, onMessage, sendReady, sendInitialized, sendHeightChanged, isIframeEmbedded, MessageTypes } from '@/integration/bridge'
import { cancelAllRPC } from '@/integration/rpc'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { isValidHostInitialize, normalizeHostInitialize } from '@/integration/hostContext'
import { setIntegrationSessionId, clearIntegrationSession } from '@/utils/session'
import { bootstrapIntegrationSession } from '@/services/api'

const router = useRouter()
const route = useRoute()

const activeIndex = ref('ad-campaign')
const isEmbedMode = ref(false)
const isIframeMode = isIframeEmbedded()
const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()
const messageUnsubscribers = []
let hostInitializeQueue = Promise.resolve()

const menuItems = [
  { key: 'ad-campaign', label: '标准广告投放', icon: TrendCharts, route: 'ad-campaign', mode: 'standard' },
  { key: 'video-generation', label: '视频生成', icon: VideoCamera, route: 'video-generation', children: [
    { key: 'ad-campaign-carousel', label: '视频广告投放', route: 'ad-campaign', mode: 'carousel' }
  ]},
  { key: 'image-stitch', label: '图片拼接', icon: PictureFilled, route: 'image-stitch', children: [
    { key: 'ad-campaign-stitch', label: '拼图模式广告投放', route: 'ad-campaign', mode: 'stitch_sync' }
  ]}
]

// 检测嵌入模式 + 集成模式判定
const checkEmbedMode = () => {
  const urlParams = new URLSearchParams(window.location.search)
  const isEmbedParam = urlParams.get('embed') === 'true'
  
  if (isIframeMode) {
    isEmbedMode.value = true
    // iframe 中先进入 pending，等待 HOST_INITIALIZE
    integrationStore.enterPending()
  } else {
    // 顶层窗口 → 独立模式
    integrationStore.enterStandalone()
  }
  
  if (isEmbedParam) {
    isEmbedMode.value = true
  }
}

// 在首次渲染前进入 pending，避免 iframe 子页面先发出匿名业务请求。
checkEmbedMode()

const bootstrapForSession = async (sessionId) => {
  try {
    await bootstrapIntegrationSession()
  } catch (error) {
    if (integrationStore.sessionId === sessionId) {
      clearIntegrationSession()
      integrationStore.enterPending()
    }
    throw error
  }
  return integrationStore.sessionId === sessionId && integrationStore.isFBIntegrated
}

const processHostInitialize = async (payload, event) => {
  const normalizedPayload = normalizeHostInitialize(payload)
  if (!isValidHostInitialize(normalizedPayload)) {
    console.warn('[App] HOST_INITIALIZE 上下文无效，忽略')
    return
  }

  const result = integrationStore.applyHostInitialize({
    ...normalizedPayload,
    _hostOrigin: event.origin
  })

  const sessionId = normalizedPayload.sessionId
  if (!result.applied) {
    if (result.tokenRefreshed && !await bootstrapForSession(sessionId)) return
    if (integrationStore.sessionId === sessionId && integrationStore.isFBIntegrated) {
      sendInitialized(sessionId)
    }
    return
  }

  if (result.sessionChanged) cancelAllRPC()
  // applyHostInitialize 已完成判重；只有唯一 applied=true 的处理器可以重置业务状态。
  adCampaignStore.clearHostBusinessContext(sessionId)
  setIntegrationSessionId(sessionId)
  if (!await bootstrapForSession(sessionId)) return
  sendInitialized(sessionId)
  console.log('[App] FB 集成模式已激活')
}

const handleHostInitialize = (payload, event) => {
  const task = () => processHostInitialize(payload, event)
  const current = hostInitializeQueue.then(task, task)
  hostInitializeQueue = current.catch(() => {})
  return current
}

// 处理 HOST_TOKEN_REFRESHED
const processTokenRefreshed = async (payload) => {
  const token = payload?.token || payload?.integrationToken
  if (integrationStore.isFBIntegrated && token && payload.expiresAt) {
    const sessionId = integrationStore.sessionId
    if (payload.sessionId && payload.sessionId !== sessionId) return
    integrationStore.refreshToken(token, payload.expiresAt)
    await bootstrapForSession(sessionId)
  }
}

const handleTokenRefreshed = (payload) => {
  const task = () => processTokenRefreshed(payload)
  const current = hostInitializeQueue.then(task, task)
  hostInitializeQueue = current.catch(() => {})
  return current
}

// 处理 HOST_NAVIGATE
const handleHostNavigate = (payload) => {
  if (!integrationStore.isFBIntegrated) return
  
  const { route: targetRoute, mode } = payload
  if (!targetRoute) return

  const navigate = async () => {
    if (mode) {
      const confirmed = await adCampaignStore.handleModeChange(mode)
      if (!confirmed) return
    }
    if (router.currentRoute.value.name !== targetRoute) {
      await router.push({ name: targetRoute })
    }
  }
  navigate().catch(err => console.error('[App] HOST_NAVIGATE 失败:', err))
}

// 路由变化更新激活菜单
watch(() => route.name, (name) => {
  if (!name) return
  if (name === 'ad-campaign' || name === 'ad-campaign-embed') {
    const adCampaignKeys = ['ad-campaign', 'ad-campaign-carousel', 'ad-campaign-stitch']
    if (!adCampaignKeys.includes(activeIndex.value)) {
      activeIndex.value = 'ad-campaign'
    }
  } else {
    activeIndex.value = name
  }
}, { immediate: true })

// 菜单点击
const handleSelect = async (key, routeName, mode) => {
  activeIndex.value = key
  if (mode) {
    const confirmed = await adCampaignStore.handleModeChange(mode)
    if (!confirmed) return
  }
  router.push({ name: routeName || key })
}

// 子菜单点击
const handleSubSelect = async (child) => {
  activeIndex.value = child.key
  if (child.mode) {
    if (adCampaignStore.workflowMode !== child.mode) {
      const confirmed = await adCampaignStore.handleModeChange(child.mode)
      if (!confirmed) return
    }
  }
  router.push({ name: child.route })
}
const sendHeightToParent = () => {
  try {
    const height = document.documentElement.scrollHeight
    // FB 集成模式使用 bridge，独立模式兼容原有 postMessage
    if (isIframeMode) {
      sendHeightChanged(height)
    } else {
      window.parent.postMessage({ type: 'iframe-resize', height }, '*')
    }
  } catch (e) { /* 忽略跨域 */ }
}

let observer = null

onMounted(() => {
  try {
    initBridge()

    console.log('[App] 挂载完成, isEmbedMode:', isEmbedMode.value, 'mode:', integrationStore.mode)
    
    if (isIframeMode) {
      messageUnsubscribers.push(
        onMessage(MessageTypes.HOST_INITIALIZE, handleHostInitialize),
        onMessage(MessageTypes.HOST_TOKEN_REFRESHED, handleTokenRefreshed),
        onMessage(MessageTypes.HOST_NAVIGATE, handleHostNavigate)
      )
      
      console.log('[App] 发送 RONGHE_READY...')
      sendReady()
      console.log('[App] RONGHE_READY 已发送')
      
      sendHeightToParent()
      observer = new ResizeObserver(() => sendHeightToParent())
      observer.observe(document.body)
      window.addEventListener('resize', sendHeightToParent)
    }
  } catch (err) {
    console.error('[App] 初始化失败:', err)
  }
})

onUnmounted(() => {
  if (observer) {
    observer.disconnect()
    observer = null
  }
  window.removeEventListener('resize', sendHeightToParent)
  messageUnsubscribers.splice(0).forEach(unsubscribe => unsubscribe())
  cancelAllRPC()
  destroyBridge()
  // 清理集成会话
  clearIntegrationSession()
  integrationStore.clearIntegrationContext()
})
</script>

<style scoped>
/* ============================================================
   Layout
   ============================================================ */
.layout-container {
  height: 100vh;
  display: flex;
}

/* ============================================================
   Sidebar
   ============================================================ */
.sidebar {
  width: 240px;
  background: var(--color-bg-sidebar);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  overflow: hidden;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 20px 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.brand-icon {
  font-size: 22px;
  color: var(--color-primary);
  line-height: 1;
}

.brand-text {
  font-size: 17px;
  font-weight: 700;
  color: var(--color-text-on-dark);
  letter-spacing: 0.5px;
}

/* ============================================================
   Navigation
   ============================================================ */
.sidebar-nav {
  flex: 1;
  padding: 12px 0;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 2px 10px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all var(--transition-fast);
  position: relative;
  border-left: 3px solid transparent;
}

.nav-item:hover {
  background: var(--color-bg-sidebar-hover);
  color: var(--color-text-on-dark);
}

.nav-item.active {
  background: var(--color-bg-sidebar-active);
  color: var(--color-primary-light);
  border-left-color: var(--color-primary);
}

.nav-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.nav-label {
  white-space: nowrap;
}

.nav-group {
  justify-content: flex-start;
}

.nav-submenu {
  padding: 4px 0;
}

.nav-subitem {
  padding: 8px 14px 8px 50px;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all var(--transition-fast);
  border-left: 3px solid transparent;
  margin: 1px 10px;
  border-radius: var(--radius-md);
}

.nav-subitem:hover {
  background: var(--color-bg-sidebar-hover);
  color: var(--color-text-on-dark);
}

.nav-subitem.active {
  background: var(--color-bg-sidebar-active);
  color: var(--color-primary-light);
  border-left-color: var(--color-primary);
}

/* ============================================================
   Sidebar Footer
   ============================================================ */
.sidebar-footer {
  padding: 14px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  text-align: center;
}

.version-text {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.25);
  letter-spacing: 1px;
  text-transform: uppercase;
}

/* ============================================================
   Main Content
   ============================================================ */
.main-content {
  flex: 1;
  background: var(--color-bg-page);
  overflow-y: auto;
  padding: var(--space-6);
}

.integration-pending {
  display: grid;
  min-height: 100vh;
  place-items: center;
  color: var(--color-text-secondary);
  background: var(--color-bg-page);
}

/* ============================================================
   Embed Mode
   ============================================================ */
.embed-mode .sidebar {
  display: none !important;
}

.embed-mode .main-content {
  padding: 0;
}

.embed-mode .layout-container {
  height: 100vh;
}
</style>
