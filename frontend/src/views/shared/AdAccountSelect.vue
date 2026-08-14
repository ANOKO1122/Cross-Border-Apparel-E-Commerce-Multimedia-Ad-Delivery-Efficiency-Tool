<template>
  <div v-if="canSelectAccount" class="account-select">
    <label>广告账户</label>
    <el-select
      v-model="selectedAccountId"
      :loading="loading"
      :disabled="!shopId"
      clearable
      filterable
      placeholder="选择当前店铺的广告账户"
      @change="handleAccountChange"
    >
      <el-option
        v-for="account in accounts"
        :key="account.id"
        :label="getAccountLabel(account)"
        :value="String(account.id)"
      />
    </el-select>
    <span v-if="loadError" class="account-error">{{ loadError }}</span>
    <span v-else-if="shopId && !loading && accounts.length === 0" class="account-tip">当前店铺暂无配置完整且有权限的广告账户</span>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { rpcRequest } from '@/integration/rpc'
import { RPC_METHODS } from '@/integration/contracts'

const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()
const accounts = ref([])
const selectedAccountId = ref('')
const loading = ref(false)
const loadError = ref('')
let requestSequence = 0

const canSelectAccount = computed(() => integrationStore.isFBIntegrated && integrationStore.hasCapability('ad-accounts-select'))
const shopId = computed(() => String(integrationStore.selectedShop?.id || ''))

const getAccountLabel = account => `${account.name || account.accountCode}（${account.accountCode}）`

const clearSelection = ({ clearStore = true } = {}) => {
  selectedAccountId.value = ''
  if (clearStore) integrationStore.setAdAccount(null)
  adCampaignStore.applySelectedAdAccount({ domain: integrationStore.selectedShop?.domain || '' })
}

const loadAccounts = async (preferredAccountId = '') => {
  const sequence = ++requestSequence
  accounts.value = []
  loadError.value = ''
  if (!shopId.value || !canSelectAccount.value) return
  loading.value = true
  try {
    const result = await rpcRequest(RPC_METHODS.AD_ACCOUNTS_LIST, { shopId: shopId.value })
    if (sequence !== requestSequence) return
    accounts.value = Array.isArray(result?.items) ? result.items : []
    const hostAccount = accounts.value.find(account => String(account.id) === preferredAccountId)
    if (hostAccount) {
      selectedAccountId.value = preferredAccountId
      integrationStore.setAdAccount(hostAccount)
      adCampaignStore.applySelectedAdAccount(hostAccount)
    } else {
      integrationStore.setAdAccount(null)
    }
  } catch (error) {
    if (sequence !== requestSequence) return
    loadError.value = error?.message || '广告账户加载失败'
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

const handleAccountChange = value => {
  const account = accounts.value.find(item => String(item.id) === String(value || ''))
  if (!account) {
    clearSelection()
    return
  }
  integrationStore.setAdAccount(account)
  adCampaignStore.applySelectedAdAccount(account)
  ElMessage.success(`已应用广告账户：${account.name || account.accountCode}`)
}

watch([shopId, canSelectAccount, () => integrationStore.sessionId], ([, selectable]) => {
  if (!selectable || !shopId.value) return
  const preferredAccountId = String(integrationStore.adAccount?.id || '')
  clearSelection()
  loadAccounts(preferredAccountId)
}, { immediate: true })
</script>

<style scoped>
.account-select { display: grid; grid-column: 1 / -1; gap: 6px; }
.account-select label { color: var(--color-text-primary); font-size: var(--font-size-sm); font-weight: 600; }
.account-tip { color: var(--color-text-secondary); font-size: 12px; }
.account-error { color: var(--color-danger); font-size: 12px; }
</style>
