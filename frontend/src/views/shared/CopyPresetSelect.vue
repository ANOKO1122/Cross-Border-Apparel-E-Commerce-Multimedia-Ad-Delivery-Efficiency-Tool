<template>
  <div v-if="integrationStore.isFBIntegrated && integrationStore.hasCapability('personal-presets')" class="copy-preset">
    <div class="preset-header">
      <label class="preset-label">个人文案包</label>
      <div class="preset-actions">
        <el-button size="small" type="primary" @click="handleSaveAs">保存当前为文案包</el-button>
      </div>
    </div>

    <el-select
      v-model="selectedPreset"
      placeholder="选择已保存的文案包..."
      clearable
      filterable
      @change="handleApply"
      style="width: 100%; margin-bottom: 4px;"
    >
      <el-option
        v-for="item in presets"
        :key="item.id"
        :label="item.name"
        :value="item.id"
      />
    </el-select>

    <div v-if="selectedPreset" class="preset-manage">
      <el-button size="small" text @click="handleUpdate">更新当前文案包</el-button>
      <el-button size="small" text @click="handleRename">重命名</el-button>
      <el-button size="small" text type="danger" @click="handleDelete">删除</el-button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useIntegrationStore } from '@/stores/integration'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { rpcRequest } from '@/integration/rpc'
import { RPC_METHODS } from '@/integration/contracts'

const integrationStore = useIntegrationStore()
const adCampaignStore = useAdCampaignStore()
const formData = adCampaignStore.formData

const presets = ref([])
const selectedPreset = ref(null)

const showOperationError = (label, err) => {
  if (err === 'cancel' || err === 'close') return
  console.error(`[CopyPreset] ${label}失败:`, err)
  ElMessage.error(`${label}失败: ${err?.message || '未知错误'}`)
}

const loadPresets = async () => {
  try {
    const result = await rpcRequest(RPC_METHODS.COPY_PRESETS_LIST)
    presets.value = Array.isArray(result?.items) ? result.items : []
  } catch (err) {
    console.error('[CopyPreset] 加载失败:', err)
    presets.value = []
  }
}

const applyPresetToForm = (presetPayload) => {
  formData['广告语'] = presetPayload.body || ''
  formData['标题'] = presetPayload.headline || ''
  formData['描述'] = presetPayload.description || ''
}

const handleApply = async (id) => {
  if (!id) return
  const preset = presets.value.find(p => p.id === id)
  if (preset) {
    applyPresetToForm(preset.payload || preset)
    ElMessage.success(`已应用文案包: ${preset.name}`)
  }
}

const handleSaveAs = async () => {
  try {
    const { value: name } = await ElMessageBox.prompt('请输入文案包名称', '保存文案包', {
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    })
    if (!name) return
    const payload = {
      schemaVersion: 1,
      body: formData['广告语'] || '',
      headline: formData['标题'] || '',
      description: formData['描述'] || ''
    }
    await rpcRequest(RPC_METHODS.COPY_PRESETS_CREATE, { name, payload })
    ElMessage.success('文案包已保存')
    await loadPresets()
  } catch (err) { showOperationError('保存文案包', err) }
}

const handleUpdate = async () => {
  if (!selectedPreset.value) return
  try {
    await ElMessageBox.confirm('将用当前表单数据覆盖此文案包，是否继续？', '更新确认', {
      type: 'warning',
      confirmButtonText: '更新',
      cancelButtonText: '取消'
    })
    const preset = presets.value.find(p => p.id === selectedPreset.value)
    const name = preset?.name || ''
    const payload = {
      schemaVersion: 1,
      body: formData['广告语'] || '',
      headline: formData['标题'] || '',
      description: formData['描述'] || ''
    }
    await rpcRequest(RPC_METHODS.COPY_PRESETS_UPDATE, { id: selectedPreset.value, name, payload })
    ElMessage.success('文案包已更新')
    await loadPresets()
  } catch (err) { showOperationError('更新文案包', err) }
}

const handleRename = async () => {
  const preset = presets.value.find(p => p.id === selectedPreset.value)
  if (!preset) return
  try {
    const { value: name } = await ElMessageBox.prompt('请输入新的文案包名称', '重命名文案包', {
      inputValue: preset.name,
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    })
    if (!name || name === preset.name) return
    await rpcRequest(RPC_METHODS.COPY_PRESETS_UPDATE, {
      id: preset.id,
      name,
      payload: preset.payload || preset
    })
    await loadPresets()
    ElMessage.success('文案包已重命名')
  } catch (err) { showOperationError('重命名文案包', err) }
}

const handleDelete = async () => {
  if (!selectedPreset.value) return
  try {
    await ElMessageBox.confirm('将删除此文案包，不可恢复。是否继续？', '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
    await rpcRequest(RPC_METHODS.COPY_PRESETS_DELETE, { id: selectedPreset.value })
    selectedPreset.value = null
    ElMessage.success('文案包已删除')
    await loadPresets()
  } catch (err) { showOperationError('删除文案包', err) }
}

watch([
  () => integrationStore.isFBIntegrated,
  () => integrationStore.sessionId,
  () => integrationStore.hasCapability('personal-presets')
], ([integrated, _sessionId, canUsePresets]) => {
  if (integrated && canUsePresets) {
    loadPresets()
  } else {
    selectedPreset.value = null
    presets.value = []
  }
}, { immediate: true })
</script>

<style scoped>
.copy-preset {
  margin-bottom: 12px;
  padding: 8px 12px;
  background: #f0f7ff;
  border-radius: 6px;
  border: 1px solid #d0e3ff;
}
.preset-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.preset-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-primary);
}
.preset-manage {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}
</style>
