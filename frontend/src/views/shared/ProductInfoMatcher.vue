<template>
  <div v-if="canUseMatcher" class="product-info-matcher">
    <div class="matcher-copy">
      <strong>按当前专辑店铺匹配商品信息</strong>
      <span>店铺：{{ shopLabel }}</span>
    </div>
    <el-button
      type="primary"
      :loading="matching"
      :disabled="!shopId || spus.length === 0"
      @click="matchProducts"
    >
      匹配商品信息
    </el-button>
    <div class="match-status" :class="statusClass">{{ statusText }}</div>
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { rpcRequest } from '@/integration/rpc'
import { RPC_METHODS } from '@/integration/contracts'
import { parseFixedProductSpus } from '@/utils/fixedProduct'

const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()
const matching = ref(false)
const status = ref('idle')
const matchedCount = ref(0)
const missingSpus = ref([])
const errorText = ref('')
let requestSequence = 0

const canUseMatcher = computed(() => integrationStore.isFBIntegrated && integrationStore.hasCapability('shop-products-resolve'))
const shopId = computed(() => String(integrationStore.selectedShop?.id || ''))
const shopLabel = computed(() => integrationStore.selectedShop?.name || shopId.value || '请先选择专辑/投放店铺')
const spus = computed(() => parseFixedProductSpus(adCampaignStore.formData['商品SPU']))
const statusClass = computed(() => `status-${status.value}`)
const statusText = computed(() => {
  if (matching.value) return '正在按所选店铺查询商品 ID 和图片...'
  if (status.value === 'success') return `已匹配 ${matchedCount.value} / ${spus.value.length} 个商品`
  if (status.value === 'partial') return `未全部匹配，缺失：${missingSpus.value.join(', ')}`
  if (status.value === 'error') return errorText.value
  return '粘贴商品 SPU 后点击按钮；输入过程不会自动请求'
})

const invalidate = () => {
  requestSequence++
  matching.value = false
  status.value = 'idle'
  matchedCount.value = 0
  missingSpus.value = []
  errorText.value = ''
}

watch(() => adCampaignStore.formData['商品SPU'], invalidate, { flush: 'sync' })
watch(shopId, (nextShopId, previousShopId) => {
  const hadMatchedProducts = status.value === 'success'
  invalidate()
  if (previousShopId && nextShopId !== previousShopId && hadMatchedProducts) {
    adCampaignStore.clearResolvedProductContext()
  }
})
watch(() => integrationStore.sessionId, invalidate)

const matchProducts = async () => {
  const requestedSpus = spus.value
  if (!shopId.value || requestedSpus.length === 0) return
  const sequence = ++requestSequence
  matching.value = true
  status.value = 'idle'
  try {
    const result = await rpcRequest(RPC_METHODS.PRODUCTS_RESOLVE_DETAILS_BY_SPUS, {
      shopId: shopId.value,
      spus: requestedSpus
    })
    if (sequence !== requestSequence) return
    const itemBySpu = new Map((Array.isArray(result?.items) ? result.items : [])
      .filter(item => item?.spu && item?.productId && item?.imageUrl)
      .map(item => [String(item.spu), item]))
    const orderedItems = requestedSpus.map(spu => itemBySpu.get(spu)).filter(Boolean)
    const missing = new Set(Array.isArray(result?.missingSpus) ? result.missingSpus.map(String) : [])
    requestedSpus.forEach(spu => { if (!itemBySpu.has(spu)) missing.add(spu) })
    matchedCount.value = orderedItems.length
    missingSpus.value = [...missing]
    if (missingSpus.value.length > 0) {
      status.value = 'partial'
      adCampaignStore.clearResolvedProductContext()
      ElMessage.warning(`有 ${missingSpus.value.length} 个商品 SPU 未匹配，已清空旧商品 ID 和图片`)
      return
    }
    adCampaignStore.applyResolvedProductContext(orderedItems)
    matchedCount.value = orderedItems.length
    missingSpus.value = []
    matching.value = false
    status.value = 'success'
    ElMessage.success(`已匹配并填入 ${orderedItems.length} 个商品`)
  } catch (error) {
    if (sequence !== requestSequence) return
    status.value = 'error'
    errorText.value = `商品信息匹配失败：${error?.message || '未知错误'}`
    adCampaignStore.clearResolvedProductContext()
    ElMessage.error(errorText.value)
  } finally {
    if (sequence === requestSequence) matching.value = false
  }
}

onUnmounted(() => { requestSequence++ })
</script>

<style scoped>
.product-info-matcher { display: flex; grid-column: 1 / -1; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg-page); }
.matcher-copy { display: grid; flex: 1; min-width: 240px; gap: 2px; }
.matcher-copy span, .match-status { color: var(--color-text-secondary); font-size: 12px; }
.match-status { width: 100%; }
.status-success { color: #67c23a; }
.status-partial, .status-error { color: #f56c6c; }
</style>
