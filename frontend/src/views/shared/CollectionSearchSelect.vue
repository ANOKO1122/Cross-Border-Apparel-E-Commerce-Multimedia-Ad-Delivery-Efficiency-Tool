<template>
  <div v-if="integrationStore.isFBIntegrated && integrationStore.hasCapability('shop-collections')" class="collection-browser">
    <label class="field-label">专辑/投放店铺</label>
    <span v-if="isShopLocked" class="shop-lock-tip">发布店铺由 FB 平台指定，不可切换</span>
    <el-select
      v-model="selectedShopId"
      :loading="shopsLoading"
      :disabled="isShopLocked"
      placeholder="选择专辑店铺"
      class="shop-select"
      @change="handleShopChange"
    >
      <el-option
        v-for="shop in shops"
        :key="shop.shopId"
        :label="getShopLabel(shop)"
        :value="String(shop.shopId)"
        :disabled="!shop.collectionsAvailable"
      />
    </el-select>

    <label class="field-label collection-label">店铺专辑</label>
    <el-input
      v-model="searchQuery"
      clearable
      placeholder="输入专辑标题或 handle 搜索"
      @input="handleSearchInput"
      @clear="handleSearchInput('')"
    />

    <div class="collection-summary">
      <span>{{ resultSummary }}</span>
      <span v-if="hasMore">向下滚动加载更多</span>
    </div>

    <div ref="listRef" class="collection-list" @scroll="handleListScroll">
      <div v-if="loading" class="collection-state">正在加载专辑...</div>
      <div v-else-if="loadError" class="collection-state collection-error">
        <span>{{ loadError }}</span>
        <el-button text type="primary" @click="loadCollections(searchQuery)">重试</el-button>
      </div>
      <div v-else-if="!selectedShopId" class="collection-state">暂无可用专辑店铺</div>
      <div v-else-if="collections.length === 0" class="collection-state">暂无匹配专辑</div>
      <template v-else>
        <button
          v-for="item in visibleCollections"
          :key="item.id || item.path || item.title"
          type="button"
          class="collection-item"
          :class="{ selected: selectedCollection === item.path }"
          :disabled="!item.selectable || !item.path"
          @click="handleSelect(item)"
        >
          <span class="collection-title">{{ item.title }}</span>
          <span class="collection-path">{{ item.path || '无有效 handle，不可选择' }}</span>
        </button>
        <div v-if="hasMore" class="collection-more">继续向下滚动加载</div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { rpcRequest } from '@/integration/rpc'
import { RPC_METHODS } from '@/integration/contracts'
import {
  COLLECTION_BATCH_SIZE,
  chooseDefaultCollectionShop,
  getNextVisibleCount,
  isIntegrationShopLocked,
  normalizeCollectionItems
} from './collectionPagination'

const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()

const shops = ref([])
const shopsLoading = ref(false)
const selectedShopId = ref('')
const selectedCollection = ref('')
const searchQuery = ref('')
const collections = ref([])
const visibleCount = ref(COLLECTION_BATCH_SIZE)
const loading = ref(false)
const loadError = ref('')
const listRef = ref(null)
let debounceTimer = null
let requestSequence = 0

const selectedShop = computed(() => shops.value.find(shop => String(shop.shopId) === selectedShopId.value))
const isShopLocked = computed(() => isIntegrationShopLocked(
  integrationStore.entryType,
  integrationStore.sessionMode,
  integrationStore.shop?.id
))
const visibleCollections = computed(() => collections.value.slice(0, visibleCount.value))
const hasMore = computed(() => visibleCount.value < collections.value.length)
const resultSummary = computed(() => {
  if (loading.value) return '加载中'
  if (!selectedShopId.value) return '0 条专辑'
  return `已显示 ${visibleCollections.value.length} / ${collections.value.length} 条`
})

const getShopLabel = shop => `${shop.name || shop.shopDomain || shop.shopId}（${shop.collectionCount || 0} 条）${shop.collectionsAvailable ? '' : ' - 暂无专辑'}`

const resetCollectionState = (clearForm = true) => {
  requestSequence++
  selectedCollection.value = ''
  collections.value = []
  visibleCount.value = COLLECTION_BATCH_SIZE
  loadError.value = ''
  if (clearForm) adCampaignStore.formData['专辑链接'] = ''
  if (listRef.value) listRef.value.scrollTop = 0
}

const loadCollections = async (query = '') => {
  if (!selectedShopId.value) return
  const sequence = ++requestSequence
  loading.value = true
  loadError.value = ''
  visibleCount.value = COLLECTION_BATCH_SIZE

  try {
    const result = await rpcRequest(RPC_METHODS.COLLECTIONS_SEARCH, {
      shopId: selectedShopId.value,
      query: String(query || '').trim()
    })
    if (sequence !== requestSequence) return
    collections.value = normalizeCollectionItems(result?.items)
    await nextTick()
    if (listRef.value) listRef.value.scrollTop = 0
  } catch (error) {
    if (sequence !== requestSequence) return
    collections.value = []
    loadError.value = error?.message || '专辑加载失败'
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

const handleSearchInput = query => {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => loadCollections(query), 300)
}

const handleShopChange = () => {
  resetCollectionState()
  searchQuery.value = ''
  const shop = selectedShop.value
  integrationStore.setSelectedShop(shop)
  if (shop?.shopDomain && !integrationStore.adAccount?.domain) adCampaignStore.formData['广告域名'] = shop.shopDomain.replace(/^https?:\/\//, '').replace(/\/$/, '')
  loadCollections('')
}

const handleSelect = item => {
  if (!item?.selectable || !item.path) return
  selectedCollection.value = item.path
  adCampaignStore.formData['专辑链接'] = item.path
  ElMessage.success(`已选择专辑: ${item.path}`)
}

const handleListScroll = event => {
  if (!hasMore.value || loading.value) return
  const element = event.currentTarget
  if (element.scrollTop + element.clientHeight >= element.scrollHeight - 24) {
    visibleCount.value = getNextVisibleCount(visibleCount.value, collections.value.length)
  }
}

const loadShops = async () => {
  shopsLoading.value = true
  try {
    const result = await rpcRequest(RPC_METHODS.SHOPS_LIST)
    shops.value = Array.isArray(result?.items) ? result.items : []
    let hostShop = shops.value.find(shop => String(shop.shopId) === String(integrationStore.shop?.id || ''))
    if (isShopLocked.value && !hostShop) {
      hostShop = {
        shopId: String(integrationStore.shop.id),
        name: integrationStore.shop.name,
        shopDomain: integrationStore.shop.domain,
        collectionsAvailable: true,
        collectionCount: 0
      }
      shops.value.unshift(hostShop)
    }
    const defaultShop = isShopLocked.value ? hostShop : chooseDefaultCollectionShop(shops.value, integrationStore.shop?.id)
    selectedShopId.value = defaultShop ? String(defaultShop.shopId) : ''
    integrationStore.setSelectedShop(defaultShop)
    resetCollectionState()
    if (defaultShop?.shopDomain && !integrationStore.adAccount?.domain) adCampaignStore.formData['广告域名'] = defaultShop.shopDomain.replace(/^https?:\/\//, '').replace(/\/$/, '')
    if (selectedShopId.value) await loadCollections('')
  } catch (error) {
    shops.value = []
    selectedShopId.value = ''
    integrationStore.setSelectedShop(null)
    loadError.value = error?.message || '店铺列表加载失败'
  } finally {
    shopsLoading.value = false
  }
}

watch([
  () => integrationStore.isFBIntegrated,
  () => integrationStore.sessionId,
  () => integrationStore.hasCapability('shop-collections')
], ([integrated, _sessionId, canUseCollections]) => {
  resetCollectionState(integrated && canUseCollections)
  shops.value = []
  selectedShopId.value = ''
  integrationStore.setSelectedShop(null)
  searchQuery.value = ''
  if (integrated && canUseCollections) loadShops()
}, { immediate: true })

onUnmounted(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  requestSequence++
})
</script>

<style scoped>
.collection-browser {
  display: grid;
  gap: 6px;
  margin-bottom: 10px;
}

.field-label {
  color: var(--color-text-secondary);
  font-size: 12px;
}

.shop-lock-tip { color: var(--color-text-secondary); font-size: 12px; }

.collection-label {
  margin-top: 4px;
}

.shop-select {
  width: 100%;
}

.collection-summary {
  display: flex;
  min-height: 20px;
  justify-content: space-between;
  color: var(--color-text-secondary);
  font-size: 12px;
}

.collection-list {
  max-height: 320px;
  min-height: 156px;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  background: var(--color-bg-card);
}

.collection-item {
  display: grid;
  width: 100%;
  min-height: 54px;
  padding: 8px 10px;
  border: 0;
  border-bottom: 1px solid var(--color-border-light);
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  text-align: left;
}

.collection-item:hover:not(:disabled),
.collection-item.selected {
  background: var(--color-primary-light);
}

.collection-item:disabled {
  color: var(--color-text-disabled);
  cursor: not-allowed;
}

.collection-title,
.collection-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.collection-title {
  font-size: 13px;
  font-weight: 600;
}

.collection-path {
  color: var(--color-text-secondary);
  font-size: 12px;
}

.collection-state,
.collection-more {
  display: grid;
  min-height: 78px;
  place-content: center;
  color: var(--color-text-secondary);
  font-size: 13px;
  text-align: center;
}

.collection-error {
  color: var(--color-danger);
}

.collection-more {
  min-height: 34px;
}
</style>
