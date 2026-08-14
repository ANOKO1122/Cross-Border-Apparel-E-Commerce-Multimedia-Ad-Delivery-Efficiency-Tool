<template>
  <div class="country-tag-select" ref="rootRef">
    <!-- 触发区域 -->
    <div class="select-trigger" @click.stop="open = !open" :class="{ 'is-open': open }">
      <div class="trigger-tags">
        <template v-if="modelValue.length > 0">
          <el-tag
            v-for="(code, idx) in displayTags"
            :key="code"
            size="small"
            closable
            @close.stop="removeTag(code)"
            class="country-tag"
          >
            {{ code }}
          </el-tag>
          <span v-if="modelValue.length > maxDisplay" class="tag-extra">
            +{{ modelValue.length - maxDisplay }}
          </span>
        </template>
        <span v-else class="placeholder-text">{{ placeholder }}</span>
      </div>
      <el-icon class="trigger-arrow" :class="{ rotated: open }"><ArrowDown /></el-icon>
    </div>

    <!-- 下拉面板固定在当前字段下方，随表单一起滚动 -->
    <div
      v-if="open"
      class="select-dropdown"
      @click.stop
    >
        <!-- 搜索框 -->
        <div class="dropdown-search">
          <el-input
            ref="searchInputRef"
            v-model="searchText"
            placeholder="搜索国家代码或名称..."
            size="small"
            clearable
            :prefix-icon="Search"
          />
        </div>

        <!-- 快捷选择 -->
        <div class="dropdown-group">
          <div class="group-label">快捷选择</div>
          <div class="group-items">
            <div class="group-item" @click="selectGroup">
              <span class="group-name">{{ allCountriesSelected ? '取消全选' : '全选' }}</span>
              <span class="group-count">{{ countryList.length }} 国</span>
            </div>
            <div class="group-item" @click="invertSelection">
              <span class="group-name">反选</span>
              <span class="group-count">已选 {{ selectedCountryCount }} 国</span>
            </div>
          </div>
        </div>

        <!-- 所有国家 -->
        <div class="dropdown-group">
          <div class="group-label">所有国家</div>
          <div class="country-list" ref="listRef">
            <div
              v-for="country in filteredCountries"
              :key="country.code"
              class="country-item"
              :class="{ selected: modelValue.includes(country.code) }"
              @click="toggle(country.code)"
            >
              <el-checkbox
                :model-value="modelValue.includes(country.code)"
                size="small"
                @click.stop
                @change="toggle(country.code)"
              />
              <span class="country-code">{{ country.code }}</span>
              <span class="country-name">{{ country.name }}</span>
            </div>
            <div v-if="filteredCountries.length === 0" class="no-result">
              无匹配结果
            </div>
          </div>
        </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { ArrowDown, Search } from '@element-plus/icons-vue'
import { campaignCountries, excludeCountries } from '@/constants/countries'
import { invertCountrySelection, toggleAllCountries } from '@/utils/countrySelection'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  placeholder: { type: String, default: '搜索并选择国家' },
  source: { type: String, default: 'exclude' }
})

const emit = defineEmits(['update:modelValue'])

const rootRef = ref(null)
const searchInputRef = ref(null)
const open = ref(false)
const searchText = ref('')
const maxDisplay = 5

const countryList = computed(() => {
  return props.source === 'campaign' ? campaignCountries : excludeCountries
})

const displayTags = computed(() => props.modelValue.slice(0, maxDisplay))
const selectedCountryCount = computed(() => {
  const availableCodes = new Set(countryList.value.map(country => country.code))
  return props.modelValue.filter(code => availableCodes.has(code)).length
})
const allCountriesSelected = computed(() => {
  return countryList.value.length > 0 && selectedCountryCount.value === countryList.value.length
})

const filteredCountries = computed(() => {
  if (!searchText.value) return countryList.value
  const q = searchText.value.toLowerCase()
  return countryList.value.filter(c =>
    c.code.toLowerCase().includes(q) ||
    c.name.toLowerCase().includes(q)
  )
})

const toggle = (code) => {
  const arr = [...props.modelValue]
  const idx = arr.indexOf(code)
  if (idx > -1) {
    arr.splice(idx, 1)
  } else {
    arr.push(code)
  }
  emit('update:modelValue', arr)
}

const removeTag = (code) => {
  emit('update:modelValue', props.modelValue.filter(c => c !== code))
}

const selectGroup = () => {
  emit('update:modelValue', toggleAllCountries(props.modelValue, countryList.value))
}

const invertSelection = () => {
  emit('update:modelValue', invertCountrySelection(props.modelValue, countryList.value))
}

// 点击外部关闭（冒泡阶段，配合 @click.stop 阻止下拉面板内的点击冒泡）
const onClickOutside = (e) => {
  if (rootRef.value && !rootRef.value.contains(e.target)) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('click', onClickOutside))
onUnmounted(() => document.removeEventListener('click', onClickOutside))

// 打开时聚焦搜索框
watch(open, (val) => {
  if (val) {
    searchText.value = ''
    nextTick(() => {
      searchInputRef.value?.focus?.()
    })
  }
})

</script>

<style scoped>
.country-tag-select {
  position: relative;
  width: 100%;
}

/* 触发区域 */
.select-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  background: var(--color-bg-card);
  transition: border-color var(--transition-fast);
  gap: 8px;
}

.select-trigger:hover {
  border-color: var(--color-primary);
}

.select-trigger.is-open {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px rgba(14, 165, 233, 0.15);
}

.trigger-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  flex: 1;
  min-width: 0;
}

.country-tag {
  margin: 0;
}

.tag-extra {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.placeholder-text {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.trigger-arrow {
  font-size: 12px;
  color: var(--color-text-muted);
  flex-shrink: 0;
  transition: transform var(--transition-fast);
}

.trigger-arrow.rotated {
  transform: rotate(180deg);
}

/* 下拉面板 */
.select-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  width: 100%;
  max-height: 360px;
  z-index: 100;
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.dropdown-search {
  padding: 8px;
  border-bottom: 1px solid var(--color-border-light);
}

/* 分组 */
.dropdown-group {
  border-bottom: 1px solid var(--color-border-light);
}

.dropdown-group:last-child {
  border-bottom: none;
}

.group-label {
  padding: 8px 12px 4px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--color-text-muted);
  letter-spacing: 0.5px;
}

.group-items {
  padding: 0 8px 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.group-item {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-page);
  cursor: pointer;
  font-size: var(--font-size-xs);
  transition: background var(--transition-fast);
  border: 1px solid var(--color-border-light);
}

.group-item:hover {
  background: var(--color-primary-light);
  color: #fff;
  border-color: var(--color-primary-light);
}

.group-name {
  font-weight: 500;
}

.group-count {
  color: var(--color-text-muted);
  font-size: 11px;
}

.group-item:hover .group-count {
  color: rgba(255, 255, 255, 0.7);
}

/* 国家列表 */
.country-list {
  max-height: 240px;
  overflow-y: auto;
  padding: 4px 0;
}

.country-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  cursor: pointer;
  transition: background var(--transition-fast);
  font-size: var(--font-size-sm);
}

.country-item:hover {
  background: var(--color-bg-page);
}

.country-item.selected {
  background: rgba(14, 165, 233, 0.06);
}

.country-code {
  font-weight: 600;
  color: var(--color-text-primary);
  min-width: 32px;
}

.country-name {
  color: var(--color-text-secondary);
  font-size: var(--font-size-xs);
}

.no-result {
  padding: 16px;
  text-align: center;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
