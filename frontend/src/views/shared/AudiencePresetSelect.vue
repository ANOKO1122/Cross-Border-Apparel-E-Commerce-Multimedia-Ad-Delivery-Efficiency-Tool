<template>
  <div v-if="integrationStore.isFBIntegrated && integrationStore.hasCapability('personal-presets')" class="audience-preset">
    <div class="preset-header">
      <label class="preset-label">个人受众包</label>
      <div class="preset-actions">
        <el-button size="small" type="primary" @click="handleSaveAs">保存当前为受众包</el-button>
      </div>
    </div>

    <el-select
      v-model="selectedPreset"
      placeholder="选择已保存的受众包..."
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
      <el-button size="small" text @click="handleUpdate">更新当前受众包</el-button>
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
  console.error(`[AudiencePreset] ${label}失败:`, err)
  ElMessage.error(`${label}失败: ${err?.message || '未知错误'}`)
}

const loadPresets = async () => {
  try {
    const result = await rpcRequest(RPC_METHODS.AUDIENCE_PRESETS_LIST)
    presets.value = Array.isArray(result?.items) ? result.items : []
  } catch (err) {
    console.error('[AudiencePreset] 加载失败:', err)
    presets.value = []
  }
}

const collectCurrentPayload = () => {
  const advancedAudienceEnabled = formData['进阶赋能型受众'] === '开启'
  return {
    schemaVersion: 1,
    pixel: (formData['像素'] || '').replace(/^tp:/, ''),
    budget: Number(formData['预算']) || 10,
    targetCountries: Array.isArray(formData['投放国家']) ? formData['投放国家'] : (formData['投放国家'] ? formData['投放国家'].split(',') : []),
    excludedCountries: Array.isArray(formData['排除国家']) ? formData['排除国家'] : (formData['排除国家'] ? formData['排除国家'].split(',') : []),
    advancedAudienceEnabled,
    controlAgeMin: advancedAudienceEnabled ? (formData['控制选项-年龄下限'] || null) : null,
    ageMin: Number(advancedAudienceEnabled ? formData['建议受众-最小年龄'] : formData['最小年龄']) || 18,
    ageMax: Number(advancedAudienceEnabled ? formData['建议受众-最大年龄'] : formData['最大年龄']) || 65,
    gender: ['0', '1', '2'].includes(String(formData['建议受众-性别'])) ? String(formData['建议受众-性别']) : '2',
    beneficiary: formData['受益人'] || ''
  }
}

const applyPresetToForm = (presetPayload) => {
  const p = presetPayload
  formData['像素'] = p.pixel || ''
  formData['预算'] = Number(p.budget) || 10
  formData['投放国家'] = p.targetCountries || []
  formData['排除国家'] = p.excludedCountries || []
  formData['受益人'] = p.beneficiary || ''
  formData['建议受众-性别'] = ['0', '1', '2'].includes(String(p.gender)) ? String(p.gender) : '2'

  if (p.advancedAudienceEnabled) {
    adCampaignStore.toggleAdvancedAudience('开启')
    formData['最小年龄'] = ''
    formData['最大年龄'] = ''
    formData['控制选项-年龄下限'] = p.controlAgeMin ?? ''
    formData['建议受众-最小年龄'] = Number(p.ageMin) || 18
    formData['建议受众-最大年龄'] = Number(p.ageMax) || 65
  } else {
    adCampaignStore.toggleAdvancedAudience('关闭')
    formData['控制选项-年龄下限'] = ''
    formData['建议受众-最小年龄'] = ''
    formData['建议受众-最大年龄'] = ''
    formData['最小年龄'] = Number(p.ageMin) || 18
    formData['最大年龄'] = Number(p.ageMax) || 65
  }
}

const handleApply = async (id) => {
  if (!id) return
  const preset = presets.value.find(p => p.id === id)
  if (preset) {
    applyPresetToForm(preset.payload || preset)
    ElMessage.success(`已应用受众包: ${preset.name}`)
  }
}

const handleSaveAs = async () => {
  try {
    const { value: name } = await ElMessageBox.prompt('请输入受众包名称', '保存受众包', {
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    })
    if (!name) return
    const payload = collectCurrentPayload()
    await rpcRequest(RPC_METHODS.AUDIENCE_PRESETS_CREATE, { name, payload })
    ElMessage.success('受众包已保存')
    await loadPresets()
  } catch (err) { showOperationError('保存受众包', err) }
}

const handleUpdate = async () => {
  if (!selectedPreset.value) return
  try {
    await ElMessageBox.confirm('将用当前表单数据覆盖此受众包，是否继续？', '更新确认', {
      type: 'warning',
      confirmButtonText: '更新',
      cancelButtonText: '取消'
    })
    const preset = presets.value.find(p => p.id === selectedPreset.value)
    const name = preset?.name || ''
    const payload = collectCurrentPayload()
    await rpcRequest(RPC_METHODS.AUDIENCE_PRESETS_UPDATE, { id: selectedPreset.value, name, payload })
    ElMessage.success('受众包已更新')
    await loadPresets()
  } catch (err) { showOperationError('更新受众包', err) }
}

const handleRename = async () => {
  const preset = presets.value.find(p => p.id === selectedPreset.value)
  if (!preset) return
  try {
    const { value: name } = await ElMessageBox.prompt('请输入新的受众包名称', '重命名受众包', {
      inputValue: preset.name,
      confirmButtonText: '保存',
      cancelButtonText: '取消'
    })
    if (!name || name === preset.name) return
    await rpcRequest(RPC_METHODS.AUDIENCE_PRESETS_UPDATE, {
      id: preset.id,
      name,
      payload: preset.payload || preset
    })
    await loadPresets()
    ElMessage.success('受众包已重命名')
  } catch (err) { showOperationError('重命名受众包', err) }
}

const handleDelete = async () => {
  if (!selectedPreset.value) return
  try {
    await ElMessageBox.confirm('将删除此受众包，不可恢复。是否继续？', '删除确认', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
    await rpcRequest(RPC_METHODS.AUDIENCE_PRESETS_DELETE, { id: selectedPreset.value })
    selectedPreset.value = null
    ElMessage.success('受众包已删除')
    await loadPresets()
  } catch (err) { showOperationError('删除受众包', err) }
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
.audience-preset {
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
