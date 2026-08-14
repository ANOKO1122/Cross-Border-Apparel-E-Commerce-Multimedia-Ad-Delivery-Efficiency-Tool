<template>
  <div v-if="alignmentStatus" class="alignment-preview-inline">
    <!-- 预览表头部 -->
    <div class="preview-header" @click="togglePreview" :class="{ 'header-collapsed': !isPreviewExpanded }">
      <div class="header-left">
        <el-icon class="expand-icon" :class="{ 'icon-expanded': isPreviewExpanded }">
          <ArrowDown v-if="!isPreviewExpanded" />
          <ArrowUp v-else />
        </el-icon>
        <h4>数据对齐预览</h4>
      </div>
      <div class="header-right">
        <el-tag :type="alignmentStatus.allAligned ? 'success' : 'warning'" size="large">
          {{ alignmentStatus.allAligned ? '✅ 已对齐' : '⚠️ 部分对齐' }}
        </el-tag>
      </div>
    </div>

    <!-- 统计信息 -->
    <div class="preview-summary">
      <div class="summary-item">
        <span>总计:</span>
        <strong>{{ alignmentStatus.totalGroups }} 组</strong>
      </div>
      <div class="summary-item">
        <span>已对齐:</span>
        <strong style="color: #67c23a;">{{ alignmentStatus.alignedCount }} 组</strong>
      </div>
      <div class="summary-item" v-if="alignmentStatus.incompleteCount > 0">
        <span>不完整:</span>
        <strong style="color: #e6a23c;">{{ alignmentStatus.incompleteCount }} 组</strong>
      </div>
      <div class="summary-item" v-if="alignmentStatus.missingCount > 0">
        <span>缺失:</span>
        <strong style="color: #f56c6c;">{{ alignmentStatus.missingCount }} 个</strong>
      </div>
      <div class="summary-item" v-if="alignmentStatus.modifiedCount > 0">
        <span>已修改:</span>
        <strong style="color: #e6a23c;">{{ alignmentStatus.modifiedCount }} 个</strong>
      </div>
      <div class="summary-item" v-if="alignmentStatus.formLinksNotInMapping && alignmentStatus.formLinksNotInMapping.length > 0">
        <span>未映射外链:</span>
        <strong style="color: #909399;">{{ alignmentStatus.formLinksNotInMapping.length }} 个</strong>
      </div>
    </div>

    <!-- 预览列表 -->
    <transition name="slide-fade">
      <div v-show="isPreviewExpanded" class="preview-list">
        <div
          v-for="(group, index) in alignmentStatus.groups"
          :key="index"
          class="preview-item"
          :class="{
            'item-complete': group.complete,
            'item-incomplete': !group.complete && (group.matched > 0 || group.modified > 0),
            'item-unmatched': group.matched === 0 && group.missing > 0,
            'item-has-difference': group.hasDifference
          }"
        >
          <div class="item-header">
            <div class="item-header-left">
              <span class="item-index">外链 {{ index + 1 }}</span>
              <el-tag v-if="group.hasDifference" type="warning" size="small" style="margin-left: 8px;">
                有差异
              </el-tag>
              <el-tag v-if="!group.linkMatched" type="info" size="small" style="margin-left: 8px;">
                未映射
              </el-tag>
            </div>
            <div class="item-header-right">
              <el-tag
                size="small"
                :type="group.complete ? 'success' : (group.matched > 0 || group.modified > 0) ? 'warning' : 'danger'"
              >
                {{ group.matched }}/{{ group.expectedCount }}
              </el-tag>
            </div>
          </div>

          <div class="link-preview" :title="group.formLink">
            {{ group.formLink }}
          </div>

          <div class="products-preview">
            <div
              v-for="(product, pIndex) in group.products"
              :key="pIndex"
              class="product-box"
              :class="{
                'product-matched': product.status === 'matched',
                'product-missing': product.status === 'missing',
                'product-modified': product.status === 'modified',
                'product-unknown': product.status === 'unknown'
              }"
            >
              <div class="product-status-icon">
                <span v-if="product.status === 'matched'" class="icon-matched">✓</span>
                <span v-else-if="product.status === 'missing'" class="icon-missing">✗</span>
                <span v-else-if="product.status === 'modified'" class="icon-modified">⚠</span>
                <span v-else class="icon-unknown">?</span>
              </div>
              <div class="product-spu" :title="product.expectedSpu ? `期望: ${product.expectedSpu}` : ''">
                {{ product.spu || '缺失' }}
              </div>
              <div class="product-id" :title="product.expectedId ? `期望: ${product.expectedId}` : ''">
                {{ product.id || '-' }}
              </div>
              <div v-if="product.status === 'modified'" class="product-expected">
                期望: {{ product.expectedId }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { ArrowDown, ArrowUp } from '@element-plus/icons-vue'

defineProps({
  alignmentStatus: { type: Object, default: null }
})

defineEmits(['alignData'])

const isPreviewExpanded = ref(false)

const togglePreview = () => {
  isPreviewExpanded.value = !isPreviewExpanded.value
}
</script>

<style scoped>
.alignment-preview-inline {
  margin-top: 20px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--color-bg-card);
}

.preview-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: #f5f7fa;
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
}
.preview-header:hover { background: #e8edff; }

.header-left { display: flex; align-items: center; gap: 8px; }
.header-left h4 { margin: 0; font-size: 15px; color: #333; }

.expand-icon { transition: transform 0.3s; color: #667eea; }
.icon-expanded { transform: rotate(180deg); }

.header-right { display: flex; align-items: center; gap: 8px; }

.preview-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 10px 16px;
  background: var(--color-bg-page);
  border-bottom: 1px solid var(--color-border-light);
}
.summary-item { font-size: 13px; color: #666; }
.summary-item span { color: #999; }

.preview-list { padding: 12px 16px; }

.preview-item {
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 10px 12px;
  margin-bottom: 10px;
}
.item-complete { border-left: 3px solid #67c23a; }
.item-incomplete { border-left: 3px solid #e6a23c; }
.item-unmatched { border-left: 3px solid #f56c6c; }
.item-has-difference { border-left: 3px solid #e6a23c; }

.item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.item-header-left { display: flex; align-items: center; }
.item-index { font-weight: bold; font-size: 13px; color: #333; }

.link-preview {
  font-size: 11px;
  color: #909399;
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #f5f7fa;
  padding: 4px 8px;
  border-radius: 4px;
}

.products-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.product-box {
  width: 72px;
  padding: 6px;
  border-radius: 4px;
  text-align: center;
  font-size: 11px;
  border: 1px solid var(--color-border);
}

.product-matched { background: #f0f9eb; border-color: #c2e7b0; }
.product-missing { background: #fef0f0; border-color: #fbc4c4; }
.product-modified { background: #fdf6ec; border-color: #f5dab1; }
.product-unknown { background: #f5f7fa; border-color: #d3d6db; }

.product-status-icon { font-size: 14px; margin-bottom: 2px; }
.icon-matched { color: #67c23a; }
.icon-missing { color: #f56c6c; }
.icon-modified { color: #e6a23c; }
.icon-unknown { color: #909399; }

.product-spu {
  color: #333;
  font-weight: bold;
  margin-bottom: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-id {
  color: #666;
  font-size: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-expected {
  color: #e6a23c;
  font-size: 9px;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slide-fade-enter-active { transition: all 0.3s ease; }
.slide-fade-leave-active { transition: all 0.2s ease; }
.slide-fade-enter-from, .slide-fade-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}
</style>
