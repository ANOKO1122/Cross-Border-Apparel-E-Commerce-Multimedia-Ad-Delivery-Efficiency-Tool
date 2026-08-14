<template>
  <div class="ad-campaign-page">
    <div class="page-layout">
      <div class="page-container">
        <div class="page-header">
          <h1>广告投放表格生成器</h1>
          <p>快速生成Facebook广告投放表格和URL重定向配置</p>
          <div class="mode-indicator">
            <el-tag v-if="adCampaignStore.workflowMode === 'standard'" type="info" size="large">标准模式</el-tag>
            <template v-if="adCampaignStore.workflowMode === 'stitch_sync'">
              <el-tag type="warning" size="large">
                {{ adCampaignStore.isAutoStitch ? '自动混拼' : `拼图对齐 ${stitchN}:1` }}
              </el-tag>
              <el-select
                v-model="adCampaignStore.stitchRatio"
                size="small"
                style="width: 120px; margin-left: 12px;"
                @change="onStitchRatioChange"
              >
                <el-option label="自动混拼" value="auto" />
                <el-option label="1:1" value="1:1" />
                <el-option label="3:1" value="3:1" />
                <el-option label="4:1" value="4:1" />
                <el-option label="5:1" value="5:1" />
                <el-option label="6:1" value="6:1" />
              </el-select>
            </template>
            <el-tag v-if="adCampaignStore.workflowMode === 'carousel'" type="warning" size="large">视频广告投放</el-tag>
            <template v-if="adCampaignStore.workflowMode === 'carousel'">
              <el-switch
                v-model="adCampaignStore.carouselRotationEnabled"
                active-text="轮播"
                inactive-text="非轮播"
                size="small"
                style="margin-left: 12px;"
              />
            </template>
          </div>
        </div>

      <form ref="campaignForm" @submit.prevent="generateAllTables" class="campaign-form">
        <!-- 商品信息 -->
        <div class="form-section">
          <div class="section-header">
            <h2>商品信息</h2>
            <div class="section-actions">
              <el-button type="primary" :icon="Upload" @click="handleExcelImport">导入Excel</el-button>
              <el-button v-if="adCampaignStore.workflowMode === 'stitch_sync'" type="success" @click="handleAlignData">数据对齐</el-button>
            </div>
          </div>
          <el-alert
            v-if="adCampaignStore.workflowMode === 'stitch_sync' && adCampaignStore.isAutoStitch"
            class="auto-stitch-notice"
            type="info"
            :closable="false"
            show-icon
            title="自动混拼会按每条图片外链保存的规格动态对齐，可在同一批广告中混合使用单图、3 拼、4 拼、5 拼和 6 拼。未找到完整映射的外链将无法生成表格。"
          />
          <div class="form-grid">
            <div class="form-group full-width">
              <label>商品ID <span class="required">*</span></label>
              <textarea v-model="formData['商品ID']" required placeholder="每行一个ID，或使用空格/逗号/顿号批量输入" rows="3"></textarea>
            </div>
            <div class="form-group full-width">
              <label>商品SPU <span class="required">*</span></label>
              <textarea :value="formData['商品SPU']" required placeholder="每行一个SPU，或使用空格/逗号/顿号批量输入" rows="3" @input="handleProductSpuInput"></textarea>
            </div>
            <ProductInfoMatcher />
            <div class="form-group full-width">
              <label>商品图片/视频链接 <span class="required">*</span></label>
              <textarea v-model="formData['商品图片链接']" required placeholder="每行一个链接，或使用空格/逗号/顿号批量输入" rows="3"></textarea>
            </div>
            <div class="form-group">
              <label>专辑链接后缀 <span class="required">*</span></label>
              <CollectionSearchSelect />
              <input type="text" v-model="formData['专辑链接']" required placeholder="collections/xxxxx" />
            </div>
            <FixedProductMatcher />
            <div v-if="!integrationStore.isFBIntegrated || !integrationStore.hasCapability('shop-products-resolve')" class="form-group full-width">
              <label>固定部分商品ID</label>
              <textarea :value="formData['固定部分商品ID']" placeholder="每行一个ID，追加到URL表格的Redirect to字段中" rows="3" @input="handleFixedProductIdsInput"></textarea>
            </div>
          </div>
        </div>

        <!-- 对齐预览表（仅在拼图对齐模式下显示） -->
        <div v-if="alignmentStatus" class="alignment-preview">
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
                {{ alignmentStatus.allAligned ? '已对齐' : '部分对齐' }}
              </el-tag>
            </div>
          </div>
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
                    <el-tag v-if="group.expectedCount > 0" type="primary" size="small" style="margin-left: 8px;">{{ group.expectedCount === 1 ? '单图' : `${group.expectedCount} 拼` }}</el-tag>
                    <el-tag v-if="group.hasDifference" type="warning" size="small" style="margin-left: 8px;">有差异</el-tag>
                    <el-tag v-if="!group.linkMatched" type="info" size="small" style="margin-left: 8px;">未映射</el-tag>
                  </div>
                  <div class="item-header-right">
                    <el-tag size="small" :type="group.complete ? 'success' : (group.matched > 0 || group.modified > 0) ? 'warning' : 'danger'">
                      {{ group.expectedCount > 0 ? `${group.matched}/${group.expectedCount}` : '未识别' }}
                    </el-tag>
                  </div>
                </div>
                <div class="link-preview" :title="group.formLink">{{ group.formLink }}</div>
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
                      <span v-if="product.status === 'matched'" class="icon-matched">&#10003;</span>
                      <span v-else-if="product.status === 'missing'" class="icon-missing">&#10007;</span>
                      <span v-else-if="product.status === 'modified'" class="icon-modified">&#9888;</span>
                      <span v-else class="icon-unknown">?</span>
                    </div>
                    <div class="product-spu" :title="product.expectedSpu ? '期望: ' + product.expectedSpu : ''">{{ product.spu || '缺失' }}</div>
                    <div class="product-id" :title="product.expectedId ? '期望: ' + product.expectedId : ''">{{ product.id || '-' }}</div>
                    <div v-if="product.status === 'modified'" class="product-expected">期望: {{ product.expectedId }}</div>
                  </div>
                </div>
              </div>
            </div>
          </transition>
        </div>

        <!-- 投放配置 -->
        <div class="form-section">
          <h2>投放配置</h2>
          <div class="form-grid">
            <AdAccountSelect />
            <div class="form-group">
              <label>广告域名</label>
              <input type="text" v-model="formData['广告域名']" placeholder="example.com" />
            </div>
            <div class="form-group">
              <label>账户编号缩写 <span class="required">*</span></label>
              <input type="text" v-model="formData['账户编号']" required />
            </div>
            <div class="form-group">
              <label>产品批次名 <span class="required">*</span></label>
              <input type="text" v-model="formData['产品批次名']" required />
            </div>
            <div class="form-group">
              <label>发布人 <span class="required">*</span></label>
              <input type="text" v-model="formData['发布人']" required placeholder="请输入你的名字" />
            </div>
            <div class="form-group">
              <label>素材形式</label>
              <el-select v-model="formData['素材形式']">
                <el-option label="单图" value="单图" />
                <el-option label="拼图" value="拼图" />
                <el-option label="轮播视频" value="轮播视频" />
              </el-select>
            </div>
          </div>
        </div>

        <!-- 投放设置 -->
        <div class="form-section">
          <h2>投放设置</h2>
          <AudiencePresetSelect />
          <div class="form-grid">
            <div class="form-group">
              <label>像素</label>
              <div class="prefix-input">
                <span class="prefix">tp:</span>
                <input type="text" v-model="formData['像素']" placeholder="Facebook像素ID" class="input-with-prefix" />
              </div>
            </div>
            <div class="form-group">
              <label>预算</label>
              <input type="number" v-model="formData['预算']" min="1" placeholder="10" />
            </div>
            <div class="form-group">
              <label>投放国家 <span class="required">*</span></label>
              <CountryTagSelect v-model="formData['投放国家']" source="campaign" placeholder="搜索并选择投放国家" />
            </div>
            <div class="form-group">
              <label>排除国家</label>
              <CountryTagSelect v-model="formData['排除国家']" placeholder="搜索并选择排除国家" />
            </div>
            <div class="form-group full-width">
              <label>投放区域</label>
              <RegionCardSelect v-model="formData['投放区域']" />
            </div>
          </div>
        </div>

        <!-- 受众设置 -->
        <div class="form-section">
          <h2>受众设置</h2>
          <div class="form-grid">
            <div class="form-group">
              <label>进阶赋能型受众</label>
              <el-switch
                v-model="advancedAudienceEnabled"
                active-text="开启"
                inactive-text="关闭"
                @change="toggleAdvancedAudience"
              />
            </div>
            <template v-if="advancedAudienceEnabled">
              <div class="form-group">
                <label>控制选项-年龄下限</label>
                <el-input-number v-model="formData['控制选项-年龄下限']" :min="13" :max="65" />
              </div>
              <div class="form-group">
                <label>建议受众-性别</label>
                <el-select v-model="formData['建议受众-性别']">
                <el-option label="Men" value="1" />
                <el-option label="Women" value="2" />
                <el-option label="ALL" value="0" />
                </el-select>
              </div>
              <div class="form-group">
                <label>建议受众-最小年龄</label>
                <el-input-number v-model="formData['建议受众-最小年龄']" :min="13" :max="65" />
              </div>
              <div class="form-group">
                <label>建议受众-最大年龄</label>
                <el-input-number v-model="formData['建议受众-最大年龄']" :min="13" :max="65" />
              </div>
            </template>
            <template v-else>
              <div class="form-group">
                <label>建议受众-性别</label>
                <el-select v-model="formData['建议受众-性别']">
                <el-option label="Men" value="1" />
                <el-option label="Women" value="2" />
                <el-option label="ALL" value="0" />
                </el-select>
              </div>
              <div class="form-group">
                <label>最小年龄</label>
                <el-input-number v-model="formData['最小年龄']" :min="13" :max="65" />
              </div>
              <div class="form-group">
                <label>最大年龄</label>
                <el-input-number v-model="formData['最大年龄']" :min="13" :max="65" />
              </div>
            </template>
          </div>
        </div>

        <!-- 广告内容 -->
        <div class="form-section">
          <h2>广告内容</h2>
          <CopyPresetSelect />
          <div class="form-grid">
            <div class="form-group full-width">
              <label>广告语 <span class="required">*</span></label>
              <textarea v-model="formData['广告语']" required placeholder="输入广告语内容" rows="3"></textarea>
            </div>
            <div class="form-group">
              <label>标题 <span class="required">*</span></label>
              <input type="text" v-model="formData['标题']" required />
            </div>
            <div class="form-group full-width">
              <label>描述</label>
              <textarea v-model="formData['描述']" placeholder="输入产品描述（选填）" rows="3"></textarea>
            </div>
            <div class="form-group">
              <label>受益人</label>
              <input type="text" v-model="formData['受益人']" placeholder="受益人信息" />
            </div>
          </div>
        </div>

        <!-- 广告架构与生成前预览 -->
        <div class="form-section architecture-section">
          <div class="section-header architecture-header">
            <div>
              <h2>广告架构与生成预览</h2>
              <p class="section-description">调整结构后，下方系列名、组名和广告名会实时更新。</p>
            </div>
            <el-tooltip
              placement="top"
              :show-after="250"
              content="先按当前标准、拼图或轮播规则形成广告，再依次装入广告组和广告系列。最后一个广告组或系列不满时不会补空行。"
            >
              <el-button class="help-button" text circle aria-label="广告架构功能说明">
                <el-icon><QuestionFilled /></el-icon>
              </el-button>
            </el-tooltip>
          </div>

          <div class="architecture-controls">
            <div class="architecture-control">
              <div class="control-label">
                每个广告系列的广告组
                <el-tooltip content="默认把本次所有广告组放在同一个广告系列；选择自定义后，达到指定广告组数会创建下一个系列。" placement="top">
                  <el-icon class="inline-help"><QuestionFilled /></el-icon>
                </el-tooltip>
              </div>
              <el-radio-group v-model="formData['广告架构-系列模式']">
                <el-radio-button label="all">全部放同一系列</el-radio-button>
                <el-radio-button label="custom">自定义数量</el-radio-button>
              </el-radio-group>
              <el-input-number
                v-if="formData['广告架构-系列模式'] === 'custom'"
                v-model="formData['广告架构-每系列广告组数']"
                :min="1"
                :max="999"
                controls-position="right"
                aria-label="每个广告系列的广告组数量"
              />
            </div>

            <div class="architecture-control">
              <div class="control-label">
                每个广告组的广告数
                <el-tooltip content="多条广告放入同一广告组时，会在表格中复用相同的 Ad Set Name。" placement="top">
                  <el-icon class="inline-help"><QuestionFilled /></el-icon>
                </el-tooltip>
              </div>
              <el-input-number
                v-model="formData['广告架构-每广告组广告数']"
                :min="1"
                :max="999"
                controls-position="right"
                aria-label="每个广告组的广告数量"
              />
            </div>

            <div class="architecture-control budget-control">
              <div class="control-label">
                预算层级
                <el-tooltip content="广告系列预算写入 Campaign Daily Budget；广告组预算写入 Ad Set Daily Budget。预算不会自动平分。" placement="top">
                  <el-icon class="inline-help"><QuestionFilled /></el-icon>
                </el-tooltip>
              </div>
              <el-radio-group v-model="formData['广告架构-预算层级']">
                <el-radio-button label="adSet">广告组预算</el-radio-button>
                <el-radio-button label="campaign">广告系列预算</el-radio-button>
              </el-radio-group>
            </div>
          </div>

          <div class="architecture-summary">
            <div class="summary-metric">
              <span>广告</span>
              <strong>{{ architectureSummary.ads }}</strong>
            </div>
            <div class="summary-arrow">→</div>
            <div class="summary-metric adset-metric">
              <span>广告组</span>
              <strong>{{ architectureSummary.adSets }}</strong>
            </div>
            <div class="summary-arrow">→</div>
            <div class="summary-metric campaign-metric">
              <span>广告系列</span>
              <strong>{{ architectureSummary.campaigns }}</strong>
            </div>
            <div class="architecture-rule">{{ architectureRuleText }}</div>
          </div>

          <div v-if="architecturePreviewRows.length" class="architecture-table-wrap">
            <el-table
              :data="paginatedArchitectureRows"
              :row-key="row => row.rowKey"
              :row-class-name="architectureRowClassName"
              max-height="480"
              border
              stripe
              table-layout="fixed"
            >
              <el-table-column prop="index" label="#" width="52" align="center" fixed />
              <el-table-column label="商品" width="180">
                <template #default="{ row }">
                  <div class="product-cell">
                    <strong :title="row.productSpu">{{ row.productSpu || '-' }}</strong>
                    <span :title="row.productId">ID: {{ row.productId || '-' }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="图片/视频链接" width="260">
                <template #default="{ row }">
                  <div class="media-cell">
                    <template v-if="row.mediaKind === 'image' && getSafeHttpUrl(row.mediaLink)">
                      <img
                        v-if="!failedMediaUrls.has(row.mediaLink)"
                        class="media-thumb"
                        :src="getSafeHttpUrl(row.mediaLink)"
                        :alt="`素材 ${row.index}`"
                        loading="lazy"
                        decoding="async"
                        @error="markMediaFailed(row.mediaLink)"
                      />
                      <span v-else class="media-load-failed">加载失败</span>
                    </template>
                    <span v-else-if="row.mediaKind === 'video'" class="video-badge">视频</span>
                    <span v-else-if="row.mediaKind === 'invalid'" class="media-placeholder">无效链接</span>
                    <span v-else class="media-placeholder">无链接</span>
                    <a v-if="getSafeHttpUrl(row.mediaLink)" :href="getSafeHttpUrl(row.mediaLink)" target="_blank" rel="noopener noreferrer" :title="row.mediaLink">
                      {{ row.mediaLink }}
                    </a>
                    <span v-else-if="row.mediaLink" class="unsafe-media-text" :title="row.mediaLink">{{ row.mediaLink }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="素材主投 SPU" width="170">
                <template #default="{ row }">
                  <span class="primary-spu-cell" :title="row.primarySpu || '待补全'">
                    {{ row.primarySpu || '待补全' }}
                  </span>
                </template>
              </el-table-column>
              <el-table-column label="广告系列名" min-width="310">
                <template #default="{ row }">
                  <div class="name-cell">
                    <el-tag size="small" effect="plain">系列 {{ row.campaignIndex }}</el-tag>
                    <span :title="row.campaignName">{{ row.campaignName }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="广告组名" min-width="270">
                <template #default="{ row }">
                  <div class="name-cell">
                    <el-tag size="small" type="success" effect="plain">组 {{ row.adSetSequence }}</el-tag>
                    <span :title="row.adSetName">{{ row.adSetName }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="adName" label="广告名" min-width="330" show-overflow-tooltip />
              <el-table-column prop="campaignBudget" label="系列日预算" width="110" align="center">
                <template #default="{ row }">{{ row.campaignBudget || '空' }}</template>
              </el-table-column>
              <el-table-column prop="adSetBudget" label="广告组日预算" width="120" align="center">
                <template #default="{ row }">{{ row.adSetBudget || '空' }}</template>
              </el-table-column>
            </el-table>
            <p v-if="integrationStore.isFBIntegrated" class="architecture-material-hint">
              FB 集成模式生成时会在预览广告名末尾追加正式素材 ID；请先核对广告名、素材链接与素材主投 SPU 的对应关系。
            </p>
            <el-pagination
              v-if="architecturePreviewRows.length > previewPageSize"
              v-model:current-page="previewCurrentPage"
              class="architecture-pagination"
              background
              layout="prev, pager, next, total"
              :page-size="previewPageSize"
              :total="architecturePreviewRows.length"
            />
          </div>
          <el-empty v-else :image-size="72" description="填写商品 ID、SPU 和素材链接后，这里会实时显示生成结构" />
        </div>

      </form>

      <div class="floating-submit" :class="{ generating: adCampaignStore.generating }">
        <div v-if="adCampaignStore.generating" class="floating-loading">
          <div class="spinner"></div>
          <span>正在生成表格...</span>
        </div>
        <el-button
          v-else
          type="primary"
          size="large"
          @click="campaignForm?.requestSubmit()"
          round
        >
          <el-icon style="margin-right:6px"><Upload /></el-icon>
          预览确认并生成
        </el-button>
      </div>
    </div>

    <div class="mode-guide-sidebar">
      <div class="guide-card">
        <div class="guide-card-header">
          <span class="guide-card-icon">📋</span>
          <span>{{ modeGuideText.title }}</span>
        </div>
        <div class="guide-card-body">
          <div class="guide-section">
            <div class="guide-label">干什么用的</div>
            <div class="guide-text">{{ modeGuideText.what }}</div>
          </div>
          <div class="guide-section">
            <div class="guide-label">怎么用</div>
            <div class="guide-text">{{ modeGuideText.how }}</div>
          </div>
          <div class="guide-section">
            <div class="guide-label">跟另外两个模式的区别</div>
            <div class="guide-text">{{ modeGuideText.diff }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import axios from 'axios'
import * as XLSX from 'xlsx'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Upload, ArrowDown, ArrowUp, QuestionFilled } from '@element-plus/icons-vue'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { useIntegrationStore } from '@/stores/integration'
import { shouldApplyHostBatchName } from '@/integration/hostContext'
import { normalizeUrl } from '@/utils/urlNormalize'
import { processMultiLineInput } from '@/utils/productData'
import { processBatchInput } from '@/utils/batchProcessor'
import {
  buildArchitecturePreview,
  getAdArchitectureConfig,
  getArchitectureSummary,
  getDateStamp,
  getSafeHttpUrl,
  nextFailedMediaUrls,
} from '@/utils/adArchitecture'
import { base64toBlob, downloadFile } from '@/utils/fileUtils'
import { isVideoLink } from '@/utils/urlUtils'
import CountryTagSelect from '@/views/shared/CountryTagSelect.vue'
import RegionCardSelect from '@/views/shared/RegionCardSelect.vue'
import CollectionSearchSelect from '@/views/shared/CollectionSearchSelect.vue'
import AudiencePresetSelect from '@/views/shared/AudiencePresetSelect.vue'
import CopyPresetSelect from '@/views/shared/CopyPresetSelect.vue'
import FixedProductMatcher from '@/views/shared/FixedProductMatcher.vue'
import ProductInfoMatcher from '@/views/shared/ProductInfoMatcher.vue'
import AdAccountSelect from '@/views/shared/AdAccountSelect.vue'
import { getIntegratedRequestHeaders } from '@/services/api'
import { parseFixedProductIds } from '@/utils/fixedProduct'

const adCampaignStore = useAdCampaignStore()
const integrationStore = useIntegrationStore()
const campaignForm = ref(null)
const formData = adCampaignStore.formData
const stitchN = computed(() => adCampaignStore.getStitchN())
const isPreviewExpanded = ref(false)
const previewDateStamp = ref(getDateStamp())
const previewCurrentPage = ref(1)
const previewPageSize = 50
let previewDateTimer = null
let previewRefreshTimer = null

const onStitchRatioChange = () => {}
const togglePreview = () => { isPreviewExpanded.value = !isPreviewExpanded.value }
const handleProductSpuInput = event => {
  formData['商品SPU'] = event.target.value
  if (integrationStore.isFBIntegrated && integrationStore.hasCapability('shop-products-resolve')) {
    adCampaignStore.clearResolvedProductContext()
  }
}
const handleFixedProductIdsInput = event => {
  const ids = parseFixedProductIds(event.target.value)
  adCampaignStore.setFixedProductIdsManual(ids.join('\n'))
}

const hasPreviewInput = computed(() => {
  return ['商品ID', '商品SPU', '商品图片链接'].some(key => String(formData[key] || '').trim())
})

const architecturePreviewRows = ref([])
const failedMediaUrls = ref(new Set())

watch(() => formData['商品图片链接'], () => {
  failedMediaUrls.value = nextFailedMediaUrls(failedMediaUrls.value, true)
})

const markMediaFailed = (url) => {
  if (!url || failedMediaUrls.value.has(url)) return
  const next = new Set(failedMediaUrls.value)
  next.add(url)
  failedMediaUrls.value = next
}

const refreshArchitecturePreview = () => {
  if (!hasPreviewInput.value) {
    architecturePreviewRows.value = []
    return
  }
  try {
    const records = processBatchInput(formData, adCampaignStore, { silent: true })
    architecturePreviewRows.value = buildArchitecturePreview(records, formData, previewDateStamp.value, {
      workflowMode: adCampaignStore.workflowMode,
      isVideoLink,
    })
  } catch {
    architecturePreviewRows.value = []
  }
}

watch([
  () => formData['商品ID'],
  () => formData['商品SPU'],
  () => formData['商品图片链接'],
  () => formData['发布人'],
  () => formData['账户编号'],
  () => formData['产品批次名'],
  () => formData['素材形式'],
  () => formData['投放国家'],
  () => formData['投放区域'],
  () => formData['建议受众-最小年龄'],
  () => formData['建议受众-最大年龄'],
  () => formData['最小年龄'],
  () => formData['最大年龄'],
  () => formData['预算'],
  () => formData['广告架构-系列模式'],
  () => formData['广告架构-每系列广告组数'],
  () => formData['广告架构-每广告组广告数'],
  () => formData['广告架构-预算层级'],
  () => adCampaignStore.workflowMode,
  () => adCampaignStore.stitchRatio,
  () => adCampaignStore.carouselRotationEnabled,
  () => adCampaignStore.productDataMapping,
  previewDateStamp,
], () => {
  if (previewRefreshTimer) window.clearTimeout(previewRefreshTimer)
  previewRefreshTimer = window.setTimeout(refreshArchitecturePreview, 180)
}, { deep: true, immediate: true })

const paginatedArchitectureRows = computed(() => {
  const start = (previewCurrentPage.value - 1) * previewPageSize
  return architecturePreviewRows.value.slice(start, start + previewPageSize)
})

const architectureSummary = computed(() => getArchitectureSummary(architecturePreviewRows.value))

watch(() => architecturePreviewRows.value.length, (length) => {
  const lastPage = Math.max(1, Math.ceil(length / previewPageSize))
  if (previewCurrentPage.value > lastPage) previewCurrentPage.value = lastPage
})

const architectureRuleText = computed(() => {
  const config = getAdArchitectureConfig(formData)
  const campaignText = config.campaignMode === 'all'
    ? '所有广告组放在同一系列'
    : `每系列 ${config.adSetsPerCampaign} 个广告组`
  const budgetText = config.budgetLevel === 'campaign' ? '广告系列预算' : '广告组预算'
  return `${campaignText}，每组 ${config.adsPerAdSet} 条广告，${budgetText}`
})

const architectureRowClassName = ({ row, rowIndex }) => {
  if (rowIndex === 0) return 'campaign-start-row'
  const previous = paginatedArchitectureRows.value[rowIndex - 1]
  if (previous?.campaignIndex !== row.campaignIndex) return 'campaign-start-row'
  if (previous?.adSetSequence !== row.adSetSequence) return 'adset-start-row'
  return ''
}

const hasMissingPrimarySpu = computed(() =>
  architecturePreviewRows.value.some(row => !String(row.primarySpu || '').trim())
)

const modeGuideText = computed(() => {
  const modes = {
    standard: {
      title: '标准模式',
      what: '一个商品一条广告，你填啥数据就生成啥表格，不跟图片拼接、视频生成这两个工具联动。',
      how: '填商品ID/SPU/图片链接（可Excel导入，自动筛属性=M的行）→ 填投放配置、受众、广告语 → 点右下角"生成所有表格"，下载ABO表格和URL表格。',
      diff: '按1:1出广告，不做N:1校验。没有拼图也没有视频，纯粹填表出表，适合每个商品各自独立投放。'
    },
    stitch_sync: {
      title: adCampaignStore.isAutoStitch ? '自动混拼模式' : '拼图对齐模式',
      what: adCampaignStore.isAutoStitch
        ? '同一批广告可同时使用单图、3拼、4拼、5拼和6拼。系统按每条外链保存的图片规格识别商品数量，并自动补全商品ID/SPU。'
        : '跟"图片拼接"工具配合：先在拼接页生成单图或把3~6张商品图拼成一张大图、上传外链，外链自动带到本页，然后按N:1（比如3:1）自动校验每组外链对应N个商品ID，对齐后生成表格。',
      how: '去图片拼接页拼图、上传外链（自动同步过来）→ 导入Excel筛选M属性数据 → 点"数据对齐"自动校验补齐 → 点"生成所有表格"。',
      diff: adCampaignStore.isAutoStitch
        ? '每条外链使用自己的拼图数量，不要求整批固定为同一种比例。必须由图片拼接页同步并带有完整商品映射，无法识别的外链不会生成表格。'
        : '核心是N:1：N张商品信息对应1个拼图外链。有实时对齐预览（哪些匹配、哪些缺失、哪些不一致）。必须保证每个外链都有正好N个商品ID/SPU，否则报错不生成表格。'
    },
    carousel: (() => {
      const rotation = adCampaignStore.carouselRotationEnabled
      return {
        title: '视频广告投放',
        what: rotation
          ? '跟"视频生成"工具配合。视频生成页开了轮播 → 可变图3张一组拼成一个视频。固定图（结尾）所有视频共用。视频链接自动带到本页"商品图片链接"，每3个商品ID对应1个视频链接。'
          : '跟"视频生成"工具配合。视频生成页没开轮播 → 每张可变图单独出一个视频。固定图（结尾）所有视频共用。视频链接自动带到本页"商品图片链接"，1个商品ID对应1个视频，跟标准模式一样。',
        how: rotation
          ? '去视频生成页上传可变图和固定图、设置背景/音乐、打开轮播开关 → 生成视频（链接自动同步）→ 回本页填投放配置和广告语 → 点"生成所有表格"。'
          : '去视频生成页上传可变图和固定图、设置背景/音乐 → 生成视频（链接自动同步）→ 回本页填投放配置和广告语 → 点"生成所有表格"。逻辑跟标准模式一模一样。',
        diff: rotation
          ? '出的是视频链接不是图片。轮播=3:1，3张商品信息对应1个视频。视频生成页有拖拽排序、实时预览、背景音乐。'
          : '出的是视频链接不是图片。非轮播=1:1，1张商品信息对应1个视频。逻辑和标准模式完全一样，只是素材从图片换成了视频。关了轮播开关就是标准模式套皮。'
      }
    })()
  }
  return modes[adCampaignStore.workflowMode] || modes.standard
})

const advancedAudienceEnabled = ref(formData['进阶赋能型受众'] === '开启')
watch(() => formData['进阶赋能型受众'], (v) => { advancedAudienceEnabled.value = v === '开启' })

const toggleAdvancedAudience = (v) => {
  if (v) {
    formData['进阶赋能型受众'] = '开启'
    formData['最小年龄'] = ''; formData['最大年龄'] = ''; formData['受众设置'] = []
  } else {
    formData['进阶赋能型受众'] = '关闭'
    formData['控制选项-年龄下限'] = ''; formData['建议受众-性别'] = ''
    formData['建议受众-最小年龄'] = ''; formData['建议受众-最大年龄'] = ''; formData['受众设置'] = []
  }
}

// ========== 对齐状态预览（以链接为锚点的动态校验） ==========
const alignmentStatus = computed(() => {
  if (adCampaignStore.workflowMode !== 'stitch_sync') return null

  const formLinksText = formData['商品图片链接'] || ''
  const formLinks = formLinksText.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  if (formLinks.length === 0) return {
    totalGroups: 0, alignedCount: 0, incompleteCount: 0, unmatchedCount: 0,
    missingCount: 0, modifiedCount: 0, allAligned: false, groups: [], formLinksNotInMapping: []
  }

  const stitchGroups = adCampaignStore.getStitchLinkGroups(formLinks)
  const expectedProductCount = stitchGroups.reduce((sum, group) => sum + group.expectedCount, 0)
  const parseFormSection = (text, expectedTotal) => {
    const lines = text.split('\n').map(l => l.trim())
    while (lines.length < expectedTotal) lines.push('')
    return lines.slice(0, expectedTotal)
  }
  const formIds = parseFormSection(formData['商品ID'] || '', expectedProductCount)
  const formSpus = parseFormSection(formData['商品SPU'] || '', expectedProductCount)

  const groups = []
  const formLinksNotInMapping = []
  let productCursor = 0
  stitchGroups.forEach((stitchGroup) => {
    const formLink = stitchGroup.link
    const currentN = stitchGroup.expectedCount
    const productInfo = stitchGroup.valid ? stitchGroup.productInfo : null
    const startIndex = productCursor
    productCursor += currentN
    if (!productInfo) {
      formLinksNotInMapping.push(formLink)
      const products = []
      for (let i = 0; i < currentN; i++) {
        const pos = startIndex + i
        const formId = formIds[pos] || ''
        const formSpu = formSpus[pos] || ''
        products.push({ status: formId ? 'unknown' : 'missing', id: formId || null, spu: formSpu || null, expectedId: null, expectedSpu: null })
      }
      groups.push({ externalLink: formLink, formLink, linkMatched: false, products, matched: 0, missing: products.filter(p => p.status === 'missing').length, modified: 0, expectedCount: currentN, complete: false, hasDifference: true })
      return
    }
    const products = []
    let matchedCount = 0, missingCount = 0, modifiedCount = 0
    for (let i = 0; i < currentN; i++) {
      const pos = startIndex + i
      const formId = formIds[pos] || ''
      const formSpu = formSpus[pos] || ''
      const expectedInfo = productInfo[i]
      const expectedId = expectedInfo.productId
      const expectedSpu = expectedInfo.productSpu
      let status = 'matched'
      const isIdEmpty = !formId || formId.trim() === ''
      const isSpuEmpty = !formSpu || formSpu.trim() === ''
      if (isIdEmpty || isSpuEmpty) { status = 'missing'; missingCount++ }
      else if (formId !== expectedId || formSpu !== expectedSpu) { status = 'modified'; modifiedCount++ }
      else { matchedCount++ }
      products.push({ status, id: formId || null, spu: formSpu || null, expectedId, expectedSpu })
    }
    const complete = matchedCount === currentN
    groups.push({ externalLink: formLink, formLink, linkMatched: true, products, matched: matchedCount, missing: missingCount, modified: modifiedCount, expectedCount: currentN, complete, hasDifference: missingCount > 0 || modifiedCount > 0 })
  })
  const alignedCount = groups.filter(g => g.complete).length
  const incompleteCount = groups.filter(g => !g.complete && (g.matched > 0 || g.missing > 0 || g.modified > 0)).length
  const totalMissingCount = groups.reduce((sum, g) => sum + (g.missing || 0), 0)
  const totalModifiedCount = groups.reduce((sum, g) => sum + (g.modified || 0), 0)
  return { totalGroups: groups.length, alignedCount, incompleteCount, unmatchedCount: totalMissingCount, missingCount: totalMissingCount, modifiedCount: totalModifiedCount, allAligned: alignedCount === groups.length && groups.length > 0 && formLinksNotInMapping.length === 0, groups, formLinksNotInMapping }
})

// ========== Excel 导入 ==========
const parseExcelFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = e.target?.result
        const workbook = XLSX.read(data, { type: 'binary' })
        const sheetName = workbook.SheetNames[0]
        const worksheet = workbook.Sheets[sheetName]
        const jsonData = XLSX.utils.sheet_to_json(worksheet)
        resolve(jsonData)
      } catch (error) {
        reject(new Error('Excel文件解析失败：' + error.message))
      }
    }
    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsBinaryString(file)
  })
}

const autoDetectHeaders = (firstRow) => {
  const headers = {}
  const headerPatterns = {
    productId: ['商品ID', '商品id', '商品 Id', 'productid', 'product id'],
    productSpu: ['商品SPU', '商品spu', '商品 Spu', 'productspu', 'product spu'],
    productImage: ['商品主图', '商品主圖', '主图', '主圖', 'productmainimage', 'product main image'],
    productAttribute: ['商品属性*', '商品屬性*', '商品属性', '商品屬性', 'productattribute', 'product attribute']
  }
  Object.keys(firstRow).forEach(key => {
    const nk = String(key).trim()
    Object.keys(headerPatterns).forEach(pk => {
      headerPatterns[pk].forEach(p => {
        if (nk === p || nk.includes(p)) headers[pk] = key
      })
    })
  })
  return headers
}

const checkRequiredHeaders = (headers) => {
  const required = ['productId', 'productSpu', 'productImage', 'productAttribute']
  return required.filter(key => !headers[key])
}

const handleExcelImport = () => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.xlsx,.xls'
  input.onchange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      ElMessage.info('正在解析Excel文件...')
      const jsonData = await parseExcelFile(file)
      if (!jsonData || jsonData.length === 0) { ElMessage.warning('Excel文件为空或格式不正确'); return }

      const firstRow = jsonData[0] || {}
      const headers = autoDetectHeaders(firstRow)

      const missingHeaders = checkRequiredHeaders(headers)
      if (missingHeaders.length > 0) {
        const labels = { productId: '商品ID', productSpu: '商品SPU', productImage: '商品主图', productAttribute: '商品属性*' }
        ElMessage.warning(`无法自动识别表头：${missingHeaders.map(k => labels[k]).join(', ')}，请确保Excel文件包含正确的表头`)
        return
      }

      // 筛选"商品属性*"为"M"的行
      const filteredData = jsonData.filter(row => {
        const v = String(row[headers.productAttribute] || '').trim().toUpperCase()
        return v === 'M'
      })
      if (filteredData.length === 0) { ElMessage.warning('没有找到商品属性*为"M"的数据'); return }

      // 逐行提取，保证三列对齐
      const extractedData = { productIds: [], productSpus: [], productImages: [] }
      filteredData.forEach(row => {
        const id = String(row[headers.productId] || '').trim()
        const spu = String(row[headers.productSpu] || '').trim()
        let image = String(row[headers.productImage] || '').trim()
        if (image.includes(',') || image.includes('，') || image.includes(';')) {
          image = image.split(/[,，;]/)[0].trim()
        }
        if (id && spu && image) {
          extractedData.productIds.push(id)
          extractedData.productSpus.push(spu)
          extractedData.productImages.push(image)
        }
      })

      if (extractedData.productIds.length === 0) { ElMessage.warning('没有提取到有效数据'); return }

      try {
        await ElMessageBox.confirm(
          `将导入 ${extractedData.productIds.length} 条数据\n\n` +
          `前3条预览：\n` +
          `1. ID: ${extractedData.productIds[0] || '-'}, SPU: ${extractedData.productSpus[0] || '-'}\n` +
          `2. ID: ${extractedData.productIds[1] || '-'}, SPU: ${extractedData.productSpus[1] || '-'}\n` +
          `3. ID: ${extractedData.productIds[2] || '-'}, SPU: ${extractedData.productSpus[2] || '-'}`,
          '导入预览',
          { confirmButtonText: '确认导入', cancelButtonText: '取消', type: 'info' }
        )
      } catch { return }

      formData['商品ID'] = extractedData.productIds.join('\n')
      formData['商品SPU'] = extractedData.productSpus.join('\n')
      formData['商品图片链接'] = extractedData.productImages.join('\n')

      const normalizedImages = extractedData.productImages.map(img => normalizeUrl(img))
      adCampaignStore.buildImageToProductMapping(extractedData.productIds, extractedData.productSpus, normalizedImages)
      adCampaignStore.scanAndTagMaterials(extractedData.productIds, extractedData.productSpus, extractedData.productImages)
      adCampaignStore.syncSource = 'excel'
      ElMessage.success(`成功导入 ${extractedData.productIds.length} 条数据`)
    } catch (err) {
      console.error('Excel导入失败:', err)
      ElMessage.error('Excel导入失败：' + err.message)
    }
  }
  input.click()
}

// ========== 智能对齐逻辑（以链接为锚点） ==========
const handleAlignData = () => {
  if (adCampaignStore.workflowMode !== 'stitch_sync') { ElMessage.warning('请先切换到拼图对齐模式'); return }

  const formLinksText = formData['商品图片链接'] || ''
  const formLinks = formLinksText.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  if (formLinks.length === 0) { ElMessage.warning('请先同步外链或输入商品图片链接'); return }

  const stitchGroups = adCampaignStore.getStitchLinkGroups(formLinks)
  const invalidGroupIndex = adCampaignStore.isAutoStitch
    ? stitchGroups.findIndex(group => !group.valid)
    : -1
  if (invalidGroupIndex !== -1) {
    ElMessage.error(`第 ${invalidGroupIndex + 1} 条外链未找到完整的拼图规格和商品映射，无法自动混拼对齐`)
    return
  }

  const expectedProductCount = stitchGroups.reduce((sum, group) => sum + group.expectedCount, 0)
  const parseFormSection = (text, expectedTotal) => {
    const lines = text.split('\n').map(l => l.trim())
    while (lines.length < expectedTotal) lines.push('')
    return lines.slice(0, expectedTotal)
  }
  const currentIds = parseFormSection(formData['商品ID'] || '', expectedProductCount)
  const currentSpus = parseFormSection(formData['商品SPU'] || '', expectedProductCount)

  const alignedIds = []
  const alignedSpus = []
  const alignedLinks = []
  let filledCount = 0, keptCount = 0

  let productCursor = 0
  stitchGroups.forEach((stitchGroup) => {
    const formLink = stitchGroup.link
    const productInfo = stitchGroup.productInfo
    const currentN = stitchGroup.expectedCount
    const startIndex = productCursor
    productCursor += currentN
    if (productInfo && productInfo.length === currentN) {
      for (let i = 0; i < currentN; i++) {
        const pos = startIndex + i
        const formId = currentIds[pos] || ''
        const formSpu = currentSpus[pos] || ''
        const expectedInfo = productInfo[i]
        const expectedId = expectedInfo.productId
        const expectedSpu = expectedInfo.productSpu
        const isIdEmpty = !formId || formId.trim() === ''
        const isSpuEmpty = !formSpu || formSpu.trim() === ''
        if (isIdEmpty || isSpuEmpty) {
          alignedIds.push(isIdEmpty ? expectedId : formId)
          alignedSpus.push(isSpuEmpty ? expectedSpu : formSpu)
          filledCount++
        } else if (formId !== expectedId || formSpu !== expectedSpu) {
          alignedIds.push(expectedId)
          alignedSpus.push(expectedSpu)
          keptCount++
        } else {
          alignedIds.push(formId)
          alignedSpus.push(formSpu)
        }
      }
      alignedLinks.push(formLink)
    } else {
      for (let i = 0; i < currentN; i++) {
        const pos = startIndex + i
        alignedIds.push(currentIds[pos] || '')
        alignedSpus.push(currentSpus[pos] || '')
      }
      alignedLinks.push(formLink)
    }
  })

  while (alignedIds.length < expectedProductCount) alignedIds.push('')
  while (alignedSpus.length < expectedProductCount) alignedSpus.push('')
  alignedIds.splice(expectedProductCount)
  alignedSpus.splice(expectedProductCount)

  formData['商品ID'] = alignedIds.join('\n')
  formData['商品SPU'] = alignedSpus.join('\n')
  formData['商品图片链接'] = alignedLinks.join('\n')

  const messages = []
  if (filledCount > 0) messages.push(`补全了 ${filledCount} 个缺失的商品数据`)
  if (keptCount > 0) messages.push(`对齐了 ${keptCount} 个不匹配的商品数据`)
  if (messages.length === 0) { ElMessage.success('数据对齐完成，所有数据已匹配') }
  else { ElMessage.success(`数据对齐完成：${messages.join('，')}`) }
}

// ========== 生成表格 ==========
const generateAllTables = async () => {
  try {
    if (!adCampaignStore.validateRowCountMatch()) return
    if (!adCampaignStore.validateFixedProductMatch()) return
    if (adCampaignStore.workflowMode === 'stitch_sync') {
      if (!adCampaignStore.validateStrictStitch()) return
    }
    previewDateStamp.value = getDateStamp()
    const batchData = processBatchInput(formData, adCampaignStore).map(item => ({
      ...item,
      generatedDateStr: previewDateStamp.value,
    }))
    if (previewRefreshTimer) window.clearTimeout(previewRefreshTimer)
    refreshArchitecturePreview()
    if (integrationStore.isFBIntegrated && hasMissingPrimarySpu.value) {
      ElMessage.error('FB 集成模式下存在空的素材主投 SPU，请先补全后再生成')
      return
    }
    const summary = architectureSummary.value
    const materialHint = integrationStore.isFBIntegrated
      ? '\nFB 集成模式生成时会在预览广告名末尾追加正式素材 ID。'
      : ''
    await ElMessageBox.confirm(
      `将生成 ${summary.ads} 条广告，归入 ${summary.adSets} 个广告组和 ${summary.campaigns} 个广告系列。\n${architectureRuleText.value}\n\n请核对广告名、素材链接、素材主投 SPU 三者对应关系符合预期。${materialHint}`,
      '确认广告架构',
      {
        confirmButtonText: '确认并生成',
        cancelButtonText: '返回调整',
        type: 'info',
        distinguishCancelAndClose: true,
      }
    )
    adCampaignStore.setGenerating(true)
    let aboBlob = null, urlBlob = null
    const res = await axios.post('/api/ad-campaign/api/generate/batch-both-tables', batchData, {
      headers: getIntegratedRequestHeaders()
    })
    if (!res.data.success) throw new Error(res.data.error || '批量生成失败')
    aboBlob = base64toBlob(res.data.aboFile.data, res.data.aboFile.mimeType)
    urlBlob = base64toBlob(res.data.urlFile.data, res.data.urlFile.mimeType)
    if (aboBlob && urlBlob) {
      const aboFilename = res.data.aboFile.filename || 'ABO表格.xlsx'
      const urlFilename = res.data.urlFile.filename || 'URL表格.csv'
      const aboDownloaded = downloadFile(aboBlob, aboFilename)
      const urlDownloaded = downloadFile(urlBlob, urlFilename)
      if (!aboDownloaded || !urlDownloaded) return
      ElMessage.success('表格生成成功，正在下载...')
      
      // FB 集成模式：发送下载完成事件
      if (integrationStore.canCompleteTestSession && res.data.generationReceipt) {
        import('@/integration/bridge').then(({ sendToHost, MessageTypes }) => {
          sendToHost(MessageTypes.RONGHE_DOWNLOAD_SUCCEEDED, {
            sessionId: integrationStore.sessionId,
            generationReceipt: res.data.generationReceipt,
            downloads: ['abo', 'urlRedirect']
          })
          console.log('[AdCampaign] 已发送下载完成事件')
        })
      }
    }
  } catch (err) {
    if (err === 'cancel' || err === 'close') return
    ElMessage.error('生成失败: ' + (err.response?.data?.error || err.message))
  } finally {
    adCampaignStore.setGenerating(false)
  }
}

// ========== FB 集成：HOST_INITIALIZE 自动填表 ==========
/**
 * 从 integration store 读取宿主上下文，自动填入表单
 * 仅在 fb-integrated 模式下生效，不覆盖用户已手动修改的字段
 */
const applyHostContext = () => {
  if (!integrationStore.isFBIntegrated) return
  if (!integrationStore.initialized) return
  
  const { publisher, shop, adAccount, products, batchName, batchNameMode } = integrationStore
  const shouldApplyHostDefaults = !adCampaignStore.fbDefaultsApplied
  
  // 产品批次名
  if (shouldApplyHostDefaults && shouldApplyHostBatchName(batchName, batchNameMode)) {
    formData['产品批次名'] = batchName
  }
  
  // 发布人
  if (shouldApplyHostDefaults && publisher && publisher.name) {
    formData['发布人'] = publisher.name
  }
  
  // 广告域名（去除协议和末尾斜杠）
  if (shouldApplyHostDefaults && shop && shop.domain) {
    let domain = shop.domain.trim()
    domain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '')
    formData['广告域名'] = domain
  }
  
  // 建立图片→商品映射（支持后续数据对齐和素材标签）
  if (products && products.length > 0) {
    const productIds = products.map(p => p.productId || '')
    const productSpus = products.map(p => p.spu || '')
    const productImages = products.map(p => p.imageUrl || '')
    adCampaignStore.applyHostProductContext(productIds, productSpus, productImages, integrationStore.sessionId)
  }

  adCampaignStore.applyFBDefaults({ adAccount, shop, sessionId: integrationStore.sessionId })
  
  console.log('[AdCampaign] 已从 FB 平台填入上下文')
}

// 页面挂载后，如果已是 FB 集成模式，自动填入
const messageUnsubscribers = []

onMounted(() => {
  previewDateTimer = window.setInterval(() => {
    const currentDateStamp = getDateStamp()
    if (previewDateStamp.value !== currentDateStamp) previewDateStamp.value = currentDateStamp
  }, 60000)
  if (integrationStore.isFBIntegrated && integrationStore.initialized) {
    applyHostContext()
  }
  
  // 监听测品人登记结果
  import('@/integration/bridge').then(({ onMessage, MessageTypes }) => {
    messageUnsubscribers.push(onMessage(MessageTypes.HOST_SESSION_COMPLETED, (payload) => {
      if (payload.sessionId !== integrationStore.sessionId) return
      if (!integrationStore.canCompleteTestSession) return
      ElMessage.success('已登记为该批次测品人')
      console.log('[AdCampaign] 测品人登记成功:', payload)
    }))
    messageUnsubscribers.push(onMessage(MessageTypes.HOST_SESSION_ERROR, (payload) => {
      if (payload.sessionId !== integrationStore.sessionId) return
      if (!integrationStore.canCompleteTestSession) return
      if (payload.code === 409) {
        ElMessage.error('测品人已达上限（最多2人）')
      } else if (payload.code === 410) {
        ElMessage.error('会话已过期')
      } else {
        ElMessage.error('测品人登记失败: ' + (payload.error || '未知错误'))
      }
    }))
  })
})

watch(
  [() => integrationStore.initialized, () => integrationStore.sessionId],
  ([initialized]) => {
    if (initialized && integrationStore.isFBIntegrated) {
      applyHostContext()
    }
  }
)

onUnmounted(() => {
  if (previewDateTimer) window.clearInterval(previewDateTimer)
  if (previewRefreshTimer) window.clearTimeout(previewRefreshTimer)
  messageUnsubscribers.splice(0).forEach(unsubscribe => unsubscribe())
})
</script>

<style scoped>
.ad-campaign-page { min-height: 100vh; background: var(--color-bg-page); padding: var(--space-6); }
.page-layout { display: flex; justify-content: center; gap: 24px; max-width: 1400px; margin: 0 auto; align-items: flex-start; }
.page-container { max-width: 1000px; margin: 0; flex: 1; min-width: 0; }
.page-header { text-align: center; margin-bottom: var(--space-8); }
.page-header h1 { font-size: var(--font-size-3xl); font-weight: 700; color: var(--color-text-primary); margin: 0; }
.page-header p { color: var(--color-text-secondary); margin: 4px 0 16px; }
.mode-indicator { display: flex; align-items: center; justify-content: center; gap: 8px; }
.auto-stitch-notice { margin-bottom: var(--space-4); text-align: left; }

.campaign-form { display: flex; flex-direction: column; gap: var(--space-5); }
.form-section { background: var(--color-bg-card); border-radius: var(--radius-lg); padding: var(--space-6); box-shadow: var(--shadow-card); }
.form-section h2 { margin: 0 0 var(--space-4); font-size: var(--font-size-lg); color: var(--color-text-primary); border-bottom: 2px solid var(--color-primary); padding-bottom: var(--space-2); display: inline-block; }
.section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-4); }
.section-header h2 { margin: 0; border: none; padding: 0; }
.section-actions { display: flex; gap: 8px; }

.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); }
.form-group.full-width { grid-column: 1 / -1; }
.form-group { display: flex; flex-direction: column; gap: 4px; }
.form-group label { font-size: var(--font-size-sm); font-weight: 600; color: var(--color-text-primary); }
.form-group .required { color: #f56c6c; }
.form-group textarea, .form-group input, .form-group select { padding: 8px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); font-size: var(--font-size-sm); background: var(--color-bg-page); color: var(--color-text-primary); resize: vertical; }
.form-group textarea:focus, .form-group input:focus { border-color: var(--color-primary); outline: none; box-shadow: 0 0 0 2px rgba(64, 158, 255, 0.2); }

/* ========== 广告架构与实时预览 ========== */
.architecture-section { border: 1px solid rgba(64, 158, 255, 0.24); overflow: hidden; }
.architecture-header { align-items: flex-start; }
.architecture-header > div:first-child { min-width: 0; }
.architecture-header h2 { margin-bottom: 4px; }
.section-description { margin: 0; color: var(--color-text-secondary); font-size: var(--font-size-sm); line-height: 1.6; }
.help-button { color: var(--color-primary); font-size: 20px; }
.architecture-controls { display: grid; grid-template-columns: 1.3fr 0.8fr 1fr; gap: 14px; padding: 16px; border-radius: var(--radius-lg); background: linear-gradient(145deg, rgba(64, 158, 255, 0.08), rgba(103, 194, 58, 0.04)); border: 1px solid rgba(64, 158, 255, 0.16); }
.architecture-control { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; min-width: 0; }
.control-label { display: flex; align-items: center; gap: 5px; font-size: var(--font-size-sm); font-weight: 700; color: var(--color-text-primary); }
.inline-help { color: var(--color-text-secondary); cursor: help; }
.architecture-control :deep(.el-radio-group) { display: flex; flex-wrap: wrap; }
.architecture-control :deep(.el-input-number) { width: 150px; }
.architecture-summary { display: flex; align-items: center; gap: 12px; margin: 16px 0 12px; padding: 14px 16px; border-radius: var(--radius-md); background: var(--color-bg-page); border: 1px solid var(--color-border); }
.summary-metric { display: flex; align-items: baseline; gap: 7px; color: var(--color-text-secondary); white-space: nowrap; }
.summary-metric strong { color: var(--color-text-primary); font-size: 22px; line-height: 1; }
.campaign-metric strong { color: var(--color-primary); }
.adset-metric strong { color: #67c23a; }
.summary-arrow { color: var(--color-text-secondary); }
.architecture-rule { margin-left: auto; color: var(--color-text-secondary); font-size: 12px; text-align: right; }
.architecture-table-wrap { width: 100%; overflow: hidden; border-radius: var(--radius-md); }
.product-cell, .name-cell { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.product-cell strong, .product-cell span, .name-cell span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.product-cell span { color: var(--color-text-secondary); font-size: 12px; }
.name-cell :deep(.el-tag) { align-self: flex-start; }
.media-cell { display: grid; grid-template-columns: 48px minmax(0, 1fr); align-items: center; gap: 8px; min-width: 0; }
.media-cell a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--color-primary); font-size: 12px; }
.unsafe-media-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--color-text-secondary); font-size: 12px; }
.media-thumb { width: 48px; height: 48px; border-radius: 6px; object-fit: cover; background: var(--color-bg-page); display: block; }
.media-load-failed { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 6px; background: #ebeef5; color: #909399; font-size: 11px; text-align: center; line-height: 1.2; }
.video-badge, .media-placeholder { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 6px; background: #303133; color: #fff; font-size: 11px; }
.media-placeholder { background: var(--color-bg-page); color: var(--color-text-secondary); border: 1px dashed var(--color-border); }
.primary-spu-cell { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.architecture-material-hint { margin: 10px 0 0; color: var(--color-text-secondary); font-size: 12px; line-height: 1.5; }
.architecture-table-wrap :deep(.campaign-start-row td) { border-top: 3px solid var(--color-primary) !important; }
.architecture-table-wrap :deep(.adset-start-row td) { border-top: 2px solid rgba(103, 194, 58, 0.72) !important; }
.architecture-pagination { display: flex; justify-content: flex-end; margin-top: 14px; }

.prefix-input { display: flex; align-items: stretch; }
.prefix { background: var(--color-bg-page); border: 1px solid var(--color-border); border-right: none; padding: 8px 12px; border-radius: var(--radius-md) 0 0 var(--radius-md); font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.input-with-prefix { border-radius: 0 var(--radius-md) var(--radius-md) 0 !important; flex: 1; }

/* ========== 对齐预览表样式 ========== */
.alignment-preview { margin-top: 20px; margin-bottom: 20px; padding: 16px; background-color: #f5f7fa; border-radius: 8px; border: 1px solid #e4e7ed; }
.preview-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding: 8px 12px; border-radius: 4px; cursor: pointer; transition: all 0.3s ease; user-select: none; }
.preview-header:hover { background-color: #f0f2f5; }
.preview-header.header-collapsed { margin-bottom: 0; border-bottom: none; }
.header-left { display: flex; align-items: center; gap: 8px; }
.expand-icon { font-size: 16px; color: #909399; transition: transform 0.3s ease; }
.expand-icon.icon-expanded { transform: rotate(0deg); }
.preview-header h4 { margin: 0; font-size: 16px; font-weight: 600; color: #303133; }
.header-right { display: flex; align-items: center; }

.preview-item { padding: 12px; background: white; border-radius: 4px; border: 2px solid #e4e7ed; transition: all 0.3s ease; }
.preview-item.item-complete { border-color: #67c23a; background-color: #f0f9ff; }
.preview-item.item-incomplete { border-color: #e6a23c; background-color: #fef9e7; }
.preview-item.item-unmatched { border-color: #f56c6c; background-color: #fef0f0; }
.preview-item.item-has-difference { border-color: #e6a23c; background-color: #fef9e7; }

.item-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.item-header-left { display: flex; align-items: center; gap: 8px; }
.item-header-right { display: flex; align-items: center; }
.item-index { font-weight: 600; font-size: 14px; color: #303133; }

.link-preview { font-size: 12px; color: #909399; margin-bottom: 12px; word-break: break-all; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.5; }

.products-preview { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); }

.product-box { padding: 8px; border-radius: 4px; text-align: center; border: 1px solid #e4e7ed; min-height: 60px; display: flex; flex-direction: column; justify-content: center; transition: all 0.3s ease; }
.product-box.product-matched { background-color: #f0f9ff; border-color: #67c23a; position: relative; }
.product-box.product-missing { background-color: #fef0f0; border-color: #f56c6c; opacity: 0.9; position: relative; }
.product-box.product-modified { background-color: #fef9e7; border-color: #e6a23c; position: relative; }
.product-box.product-unknown { background-color: #f5f7fa; border-color: #909399; opacity: 0.8; position: relative; }

.product-status-icon { position: absolute; top: 4px; right: 4px; font-size: 12px; font-weight: bold; width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background-color: rgba(255, 255, 255, 0.9); }
.icon-matched { color: #67c23a; }
.icon-missing { color: #f56c6c; }
.icon-modified { color: #e6a23c; }
.icon-unknown { color: #909399; }

.product-spu { font-weight: 600; font-size: 13px; margin-bottom: 4px; color: #303133; margin-top: 20px; }
.product-box.product-missing .product-spu, .product-box.product-unknown .product-spu { color: #909399; }
.product-box.product-modified .product-spu { color: #e6a23c; }

.product-id { font-size: 11px; color: #909399; }
.product-box.product-missing .product-id, .product-box.product-unknown .product-id { color: #c0c4cc; }

.product-expected { font-size: 10px; color: #909399; margin-top: 4px; padding-top: 4px; border-top: 1px dashed #e4e7ed; }

.preview-summary { display: flex; gap: 24px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid #e4e7ed; transition: all 0.3s ease; }
.preview-list { margin-top: 16px; margin-bottom: 0; }
.summary-item { font-size: 14px; color: #606266; }
.summary-item strong { font-weight: 600; margin-left: 4px; }

.slide-fade-enter-active { transition: all 0.3s ease-out; }
.slide-fade-leave-active { transition: all 0.3s ease-in; }
.slide-fade-enter-from { transform: translateY(-10px); opacity: 0; }
.slide-fade-leave-to { transform: translateY(-10px); opacity: 0; }

/* ========== 浮动生成按钮 ========== */
.floating-submit {
  position: fixed;
  right: 32px;
  bottom: 40px;
  z-index: 1000;
  transition: all 0.3s ease;
}
.floating-submit.generating {
  right: 24px;
  bottom: 32px;
}
.floating-submit .el-button {
  box-shadow: 0 4px 20px rgba(64, 158, 255, 0.45);
  padding: 14px 28px;
  font-size: 15px;
  font-weight: 600;
}
.floating-submit .el-button:hover {
  box-shadow: 0 6px 28px rgba(64, 158, 255, 0.6);
  transform: translateY(-2px);
}
.floating-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fff;
  padding: 12px 24px;
  border-radius: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
  font-size: 14px;
  color: var(--color-text-secondary);
}
.floating-loading .spinner {
  width: 18px;
  height: 18px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.mode-guide-sidebar { width: 260px; flex-shrink: 0; position: sticky; top: 20px; }
.guide-card { background: var(--color-bg-card); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); overflow: hidden; }
.guide-card-header { display: flex; align-items: center; gap: 8px; padding: 14px 16px; background: linear-gradient(135deg, var(--color-primary), #66b1ff); color: #fff; font-size: 15px; font-weight: 700; }
.guide-card-icon { font-size: 18px; }
.guide-card-body { padding: 16px; }
.guide-section { margin-bottom: 16px; }
.guide-section:last-child { margin-bottom: 0; }
.guide-label { font-size: 12px; font-weight: 700; color: var(--color-primary); margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px; }
.guide-text { font-size: 13px; color: var(--color-text-secondary); line-height: 1.7; }

@media (max-width: 1280px) {
  .mode-guide-sidebar { display: none; }
}

@media (max-width: 820px) {
  .ad-campaign-page { padding: var(--space-3); }
  .form-grid, .architecture-controls { grid-template-columns: 1fr; }
  .architecture-summary { flex-wrap: wrap; }
  .architecture-rule { width: 100%; margin-left: 0; text-align: left; }
  .floating-submit { right: 16px; bottom: 20px; }
  .floating-submit .el-button { padding: 12px 18px; }
}
</style>
