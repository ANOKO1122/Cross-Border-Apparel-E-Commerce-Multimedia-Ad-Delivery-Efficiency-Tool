<template>
  <div v-if="integrationStore.isFBIntegrated && integrationStore.hasCapability('shop-products-resolve')" class="fixed-product-matcher">
    <div class="matcher-header">
      <div>
        <strong>固定商品匹配</strong>
        <span class="shop-label">匹配店铺：{{ matchingShop?.name || matchingShop?.id || '未指定' }}</span>
      </div>
    </div>

    <div class="matcher-grid">
      <div class="matcher-column">
        <label>固定商品SPU</label>
        <textarea
          :value="adCampaignStore.fixedProductSpus"
          rows="4"
          placeholder="每行一个SPU，也支持逗号、顿号或空格分隔"
          @input="handleInput"
        ></textarea>
        <el-button
          type="primary"
          size="small"
          :loading="matching"
          :disabled="!canMatch || fixedSpus.length === 0"
          @click="matchProducts"
        >
          开始匹配
        </el-button>
      </div>
      <div class="matcher-column">
        <label>匹配商品ID</label>
        <textarea
          :value="adCampaignStore.formData['固定部分商品ID']"
          rows="4"
          placeholder="可直接手工填写，也可由左侧SPU匹配自动填入"
          @input="handleIdsInput"
        ></textarea>
      </div>
    </div>

    <div class="match-status" :class="statusClass">
      {{ statusText }}
    </div>
  </div>
</template>

<script setup>
import { computed, onUnmounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { rpcRequest } from '@/integration/rpc'
import { RPC_METHODS } from '@/integration/contracts'
import { parseFixedProductIds, parseFixedProductSpus } from '@/utils/fixedProduct'
import { resolveIntegrationProductShop } from './collectionPagination'

const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()
let requestSequence = 0

const fixedSpus = computed(() => parseFixedProductSpus(adCampaignStore.fixedProductSpus))
const matching = computed(() => adCampaignStore.fixedProductMatch.status === 'loading')
const matchingShop = computed(() => resolveIntegrationProductShop(
  integrationStore.selectedShop,
  integrationStore.shop
))
const matchingShopId = computed(() => String(matchingShop.value?.id || ''))
const canMatch = computed(() =>
  integrationStore.hasCapability('shop-products-resolve') &&
  !!matchingShopId.value
)
const statusClass = computed(() => `status-${adCampaignStore.fixedProductMatch.status}`)
const statusText = computed(() => {
  const state = adCampaignStore.fixedProductMatch
  if (!integrationStore.hasCapability('shop-products-resolve')) return '等待 FB 平台开放固定商品SPU匹配能力'
  if (state.status === 'loading') return '匹配中：正在匹配所选店铺商品…'
  if (state.status === 'success') return `全部成功：已匹配 ${state.items.length} / ${fixedSpus.value.length} 个 SPU`
  if (state.status === 'partial') return `部分缺失：已匹配 ${state.items.length} / ${fixedSpus.value.length} 个 SPU；未匹配：${state.missingSpus.join(', ')}`
  if (state.status === 'manual') return fixedSpus.value.length > 0
    ? '手工输入：当前使用手工填写的固定商品 ID，未采用左侧 SPU 匹配关系'
    : '手工输入：当前使用手工填写的固定商品 ID'
  if (state.status === 'error') return state.error || '匹配失败'
  return '待匹配：请输入固定商品 SPU 后点击“开始匹配”；也可直接填写右侧固定商品 ID'
})

const handleInput = event => {
  requestSequence++
  adCampaignStore.setFixedProductSpus(event.target.value)
}

const handleIdsInput = event => {
  requestSequence++
  const ids = parseFixedProductIds(event.target.value)
  adCampaignStore.setFixedProductIdsManual(ids.join('\n'))
}

const matchProducts = async () => {
  const spus = fixedSpus.value
  if (spus.length === 0) return
  if (!canMatch.value) {
    ElMessage.warning('当前 FB 会话不支持固定商品SPU匹配')
    return
  }

  const shopId = matchingShopId.value
  const sequence = ++requestSequence
  adCampaignStore.setFixedProductMatchLoading(shopId)
  try {
    const result = await rpcRequest(RPC_METHODS.PRODUCTS_RESOLVE_BY_SPUS, { shopId, spus })
    if (sequence !== requestSequence) return
    const items = Array.isArray(result?.items) ? result.items : []
    const missingSpus = Array.isArray(result?.missingSpus) ? result.missingSpus.map(String) : []
    adCampaignStore.setFixedProductMatchResult({ shopId, items, missingSpus, requestedSpus: spus })
    const actualMissing = adCampaignStore.fixedProductMatch.missingSpus
    if (actualMissing.length > 0) ElMessage.warning(`有 ${actualMissing.length} 个固定商品SPU未匹配`)
    else ElMessage.success(`已匹配 ${adCampaignStore.fixedProductMatch.items.length} 个固定商品ID`)
  } catch (error) {
    if (sequence !== requestSequence) return
    adCampaignStore.setFixedProductMatchError(error)
    ElMessage.error(`固定商品匹配失败：${error?.message || '未知错误'}`)
  }
}

watch(matchingShopId, (nextShopId, previousShopId) => {
  if (!previousShopId || nextShopId === previousShopId) return
  requestSequence++
  if (adCampaignStore.fixedProductMatch.status !== 'manual') {
    adCampaignStore.invalidateFixedProductMatch()
  }
})

onUnmounted(() => { requestSequence++ })
</script>

<style scoped>
.fixed-product-matcher { display: grid; grid-column: 1 / -1; gap: 10px; }
.matcher-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.shop-label { margin-left: 12px; color: var(--color-text-secondary); font-size: 12px; }
.matcher-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.matcher-column { display: flex; flex-direction: column; gap: 4px; }
.matcher-column label { color: var(--color-text-primary); font-size: var(--font-size-sm); font-weight: 600; }
.matcher-column textarea { padding: 8px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg-page); color: var(--color-text-primary); resize: vertical; }
.match-status { min-height: 20px; color: var(--color-text-secondary); font-size: 12px; }
.status-success, .status-manual { color: #67c23a; }
.status-partial, .status-error { color: #f56c6c; }
@media (max-width: 640px) { .matcher-grid { grid-template-columns: 1fr; } }
</style>
