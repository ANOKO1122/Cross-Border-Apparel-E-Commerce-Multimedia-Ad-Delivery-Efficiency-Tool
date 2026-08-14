<template>
  <div class="region-card-select">
    <label class="field-label">投放区域</label>
    <div class="region-cards">
      <div
        v-for="region in regions"
        :key="region.value"
        class="region-card"
        :class="{ active: isSelected(region.value) }"
        @click="toggleRegion(region.value)"
      >
        <span class="region-emoji">{{ region.emoji }}</span>
        <span class="region-code">{{ region.label }}</span>
        <span class="region-name">{{ region.name }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  modelValue: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue'])

const regions = [
  { value: 'eea', label: 'EEA', name: '欧洲经济区', emoji: '🇪🇺' },
  { value: 'nafta', label: 'NAFTA', name: '北美贸易区', emoji: '🌎' },
  { value: 'worldwide', label: 'Worldwide', name: '全球投放', emoji: '🌐' }
]

const isSelected = (value) => props.modelValue.includes(value)

const toggleRegion = (value) => {
  if (value === 'worldwide') {
    if (isSelected('worldwide')) {
      emit('update:modelValue', [])
    } else {
      emit('update:modelValue', ['worldwide'])
    }
  } else {
    let current = [...props.modelValue]
    // 取消 worldwide
    current = current.filter(v => v !== 'worldwide')
    if (isSelected(value)) {
      current = current.filter(v => v !== value)
    } else {
      current.push(value)
    }
    emit('update:modelValue', current)
  }
}
</script>

<style scoped>
.region-cards {
  display: flex;
  gap: 12px;
}
.region-card {
  flex: 1;
  padding: 16px 12px;
  border: 2px solid var(--color-border);
  border-radius: 8px;
  text-align: center;
  cursor: pointer;
  transition: all 0.3s ease;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.region-card:hover { border-color: #667eea; background: #f5f7ff; }
.region-card.active { border-color: #667eea; background: #e8edff; }
.region-emoji { font-size: 24px; }
.region-code { font-weight: bold; color: #333; }
.region-name { font-size: 12px; color: #999; }
.field-label { display: block; font-weight: bold; color: #333; margin-bottom: 10px; }
</style>
