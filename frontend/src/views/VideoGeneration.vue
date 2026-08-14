<template>
  <div class="vg-page">
    <!-- 顶部工具栏 -->
    <div class="vg-toolbar">
      <div class="vg-toolbar-left">
        <span class="vg-label">每张时长</span>
        <el-input-number v-model="videoDuration" :min="0.1" :max="10" :step="0.1" :precision="1" size="small" controls-position="right" />
        <span class="vg-label">轮播模式</span>
        <el-switch v-model="rotationMode" size="small" />
        <span class="vg-hint">{{ modeHint }}</span>
        <el-popover :visible="guideVisible" trigger="manual" placement="bottom-start" :width="440">
          <template #reference>
            <button
              type="button"
              class="vg-guide-trigger"
              @mouseenter="guideVisible = true"
              @mouseleave="hideGuideAfterHover"
              @click.stop="toggleGuide"
            >使用指导</button>
          </template>
          <div class="vg-guide">
            <div class="vg-guide-title">图片分组与视频顺序</div>
            <p><strong>非轮播（每组1张）：</strong>每张可变图生成1个视频。</p>
            <p><strong>轮播（每组3张）：</strong>可变图按当前顺序每3张一组，每组生成1个视频。</p>
            <p><strong>填写固定部分：</strong>每个视频由当前可变组开头，全部固定图接在后面。</p>
            <p><strong>不填固定部分：</strong>每个视频都包含全部可变图，当前1张或3张排在最前，其余图按原顺序接在后面。</p>
            <p class="vg-guide-example">例如9张可变图且无固定图：非轮播生成9个视频，轮播生成3个视频；生成链接会按顺序同步到广告信息页面。</p>
          </div>
        </el-popover>
      </div>
      <div class="vg-toolbar-right">
        <el-button size="small" :type="hasUnsavedChanges ? 'warning' : ''" :disabled="isSaving || lastKnownVersion === 0" :loading="isSaving" @click="saveOrder">
          {{ isSaving ? '保存中...' : (hasUnsavedChanges ? '保存顺序（有未保存改动）' : '保存顺序') }}
        </el-button>
        <el-button size="small" type="primary" :disabled="isGenerating" @click="generateVideos">生成视频</el-button>
        <el-button size="small" @click="clearAll">清空所有</el-button>
      </div>
    </div>

    <div class="vg-primary-spu-guide">
      <div class="vg-primary-spu-title">素材主投 SPU 放置规则</div>
      <div class="vg-primary-spu-copy">
        <span><strong>非轮播：</strong>每张可变图各生成一个视频，该图片对应的唯一商品 SPU 即为主投 SPU。</span>
        <span><strong>轮播：</strong>可变图按当前顺序每 3 张一组，每组第 1 张对应的商品 SPU 为主投 SPU（即第 1、4、7…张）。</span>
        <span><strong>操作：</strong>将目标商品图拖到主投位并保存顺序，同时确认广告信息页的商品 ID/SPU 保持相同顺序；固定部分不参与主投 SPU 判定。</span>
      </div>
    </div>

    <!-- 脚本依赖的隐藏占位 DOM -->
    <span id="ffmpeg-status" style="display:none"></span>
    <input type="file" id="music-file" style="display:none">
    <input type="file" id="background-file" style="display:none">
    <input type="file" id="background-video-file" style="display:none">

    <!-- 主内容区：三列 -->
    <div class="vg-main">
      <div class="vg-columns">
        <!-- 可变部分 -->
        <div class="vg-card">
          <div class="vg-card-header">
            <span class="vg-card-title">可变部分</span>
            <span class="vg-card-sub">视频开头</span>
            <span v-if="variableOrder.length" class="vg-count">{{ variableOrder.length }}</span>
          </div>

          <div class="vg-card-body">
            <div class="vg-field">
              <textarea id="variable-link-input" class="vg-textarea" rows="2" placeholder="输入图片链接，每行一个，支持 空格/逗号/顿号 分隔"></textarea>
              <div class="vg-field-actions">
                <button type="button" class="vg-link-btn" @click="manualDownloadVariableLinks">重新识别并下载</button>
              </div>
            </div>

            <div id="variable-link-download-progress" class="vg-link-progress" style="display:none">
              <div class="vg-progress-text"><span id="variable-link-download-text">下载中...</span></div>
              <div class="vg-progress-bar-bg"><div id="variable-link-download-progress-bar" class="vg-progress-bar-fill" style="width:0%"><span id="variable-link-download-percent">0%</span></div></div>
            </div>

            <div id="synced-images-section" class="vg-synced" style="display:none">
              <div class="vg-synced-list" id="synced-images-list"></div>
            </div>

            <div id="variable-download-progress" class="vg-link-progress" style="display:none">
              <div class="vg-progress-text"><span id="variable-download-text">下载中...</span></div>
              <div class="vg-progress-bar-bg"><div id="variable-download-progress-bar" class="vg-progress-bar-fill" style="width:0%"></div></div>
            </div>

            <div class="vg-upload upload-area" data-folder-type="variable" @click="variableFileInput?.click()">
              <span>点击或拖拽上传图片</span>
              <span class="vg-upload-hint">JPG, PNG, GIF, BMP, TIFF, WEBP</span>
            </div>
            <input type="file" ref="variableFileInput" multiple accept="image/*" style="display:none" @change="uploadFiles('variable', $event)">

            <div class="vg-images" v-if="variableOrder.length > 0">
              <div class="vg-images-hint">拖拽调整顺序，从上到下对应视频从先到后；轮播模式的每组主投位已标出</div>
              <draggable v-model="variableOrder" item-key="filename" :disabled="isSaving" @start="onDragStart('variable')" @change="onDragChange('variable')" ghost-class="sortable-ghost" animation="200">
                <template #item="{ element, index }">
                  <div class="vg-image-item sortable-item">
                    <span class="vg-image-idx">{{ index + 1 }}</span>
                    <img :src="element.url" class="vg-image-thumb" :alt="element.filename">
                    <span class="vg-image-name">{{ element.filename }}</span>
                    <span v-if="rotationMode && index % 3 === 0" class="vg-primary-marker">本组主投位</span>
                    <span class="vg-image-del sortable-delete" @click.stop="deleteImage(element.filename, 'variable')">&times;</span>
                  </div>
                </template>
              </draggable>
            </div>
            <div class="vg-images-empty" v-else>暂无图片</div>
          </div>
        </div>

        <!-- 固定部分 -->
        <div class="vg-card">
          <div class="vg-card-header">
            <span class="vg-card-title">固定部分</span>
            <span class="vg-card-sub">视频结尾</span>
            <span v-if="fixedOrder.length" class="vg-count">{{ fixedOrder.length }}</span>
          </div>

          <div class="vg-card-body">
            <div class="vg-field">
              <textarea id="fixed-link-input" class="vg-textarea" rows="2" placeholder="输入图片链接，每行一个，支持 空格/逗号/顿号 分隔"></textarea>
              <div class="vg-field-actions">
                <button type="button" class="vg-link-btn" @click="manualDownloadFixedLinks">重新识别并下载</button>
              </div>
            </div>

            <div id="fixed-link-download-progress" class="vg-link-progress" style="display:none">
              <div class="vg-progress-text"><span id="fixed-link-download-text">下载中...</span></div>
              <div class="vg-progress-bar-bg"><div id="fixed-link-download-progress-bar" class="vg-progress-bar-fill" style="width:0%"><span id="fixed-link-download-percent">0%</span></div></div>
            </div>

            <div class="vg-upload upload-area" data-folder-type="fixed" @click="fixedFileInput?.click()">
              <span>点击或拖拽上传图片</span>
              <span class="vg-upload-hint">JPG, PNG, GIF, BMP, TIFF, WEBP</span>
            </div>
            <input type="file" ref="fixedFileInput" multiple accept="image/*" style="display:none" @change="uploadFiles('fixed', $event)">

            <div class="vg-images" v-if="fixedOrder.length > 0">
              <div class="vg-images-hint">固定图接在视频结尾，不参与素材主投 SPU 判定</div>
              <draggable v-model="fixedOrder" item-key="filename" :disabled="isSaving" @start="onDragStart('fixed')" @change="onDragChange('fixed')" ghost-class="sortable-ghost" animation="200">
                <template #item="{ element, index }">
                  <div class="vg-image-item sortable-item">
                    <span class="vg-image-idx">{{ index + 1 }}</span>
                    <img :src="element.url" class="vg-image-thumb" :alt="element.filename">
                    <span class="vg-image-name">{{ element.filename }}</span>
                    <span class="vg-image-del sortable-delete" @click.stop="deleteImage(element.filename, 'fixed')">&times;</span>
                  </div>
                </template>
              </draggable>
            </div>
            <div class="vg-images-empty" v-else>暂无图片</div>
          </div>
        </div>

        <!-- 资源面板 -->
        <div class="vg-card vg-resources">
          <div class="vg-card-header">
            <span class="vg-card-title">资源</span>
          </div>
          <div class="vg-card-body">
            <!-- 背景图片 -->
            <div class="vg-res-group">
              <div class="vg-res-label">背景图片</div>
              <div class="vg-upload upload-area vg-upload-sm" @click="backgroundFileInput?.click()">
                <span>点击上传</span>
                <span class="vg-upload-hint">JPG, PNG, GIF, BMP, TIFF, WEBP</span>
              </div>
              <input type="file" ref="backgroundFileInput" accept="image/*" style="display:none" @change="uploadBackground">
              <div id="background-info" style="display:none">
                <div class="vg-res-info">
                  <span id="background-filename"></span>
                  <a class="vg-res-remove" @click="removeBackground">移除</a>
                </div>
                <div class="vg-res-check" style="margin-top:6px">
                  <label><input type="checkbox" id="blur-background"> 模糊背景</label>
                </div>
              </div>
            </div>

            <!-- 背景视频 -->
            <div class="vg-res-group">
              <div class="vg-res-label">背景视频</div>
              <div class="vg-upload upload-area vg-upload-sm" @click="backgroundVideoFileInput?.click()">
                <span>点击上传</span>
                <span class="vg-upload-hint">MP4, AVI, MOV, MKV, WMV, FLV, WEBM, M4V</span>
              </div>
              <input type="file" ref="backgroundVideoFileInput" accept="video/*" style="display:none" @change="uploadBackgroundVideo">
              <div id="background-video-info" class="vg-res-info" style="display:none">
                <span id="background-video-filename"></span>
                <a class="vg-res-remove" @click="removeBackgroundVideo">移除</a>
              </div>
            </div>

            <!-- 背景音乐 -->
            <div class="vg-res-group">
              <div class="vg-res-label">背景音乐</div>
              <div class="vg-music-list">
                <div v-for="music in commonMusics" :key="music.id" class="vg-music-item">
                  <audio :id="'audio-' + music.id" preload="metadata" style="display:none">
                    <source :src="getMusicUrl(music.filename)" :type="getAudioMimeType(music.filename)">
                  </audio>
                  <span class="vg-music-name">{{ music.name }}</span>
                  <button type="button" class="play-music-btn vg-music-play" :data-music-id="music.id" @click="toggleCommonMusic(music.id)">&#9654;</button>
                  <button type="button" class="use-music-btn vg-music-use" :data-music-url="getMusicUrl(music.filename)" :data-music-name="music.filename" :data-music-id="music.id" @click="useCommonMusic(getMusicUrl(music.filename), music.filename, music.id)">
                    <span class="btn-text">使用</span>
                  </button>
                </div>
              </div>
              <div class="vg-upload upload-area vg-upload-sm" @click="musicFileInput?.click()">
                <span>上传自定义音乐</span>
                <span class="vg-upload-hint">MP3, WAV, AAC, OGG, M4A, FLAC</span>
              </div>
              <input type="file" ref="musicFileInput" accept="audio/*" style="display:none" @change="uploadMusic">
              <div id="music-info" class="vg-res-info" style="display:none">
                <span id="music-filename"></span>
                <a class="vg-res-remove" @click="removeMusic">移除</a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 生成进度 -->
      <div v-if="isGenerating" class="vg-gen-progress">
        <span class="vg-gen-label">生成中...</span>
        <el-progress :percentage="generateProgress" :stroke-width="4" :show-text="false" style="flex:1" />
        <span class="vg-gen-pct">{{ Math.round(generateProgress) }}%</span>
      </div>

      <!-- 已生成视频列表（脚本通过 #videos-list 操作 DOM） -->
      <div id="videos-list"></div>
    </div>

    <!-- 结果弹窗（脚本依赖 id="resultModal" 和 id="result-content"，Bootstrap modal） -->
    <div class="modal fade" id="resultModal" tabindex="-1">
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">生成结果</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body" id="result-content"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref, computed, reactive } from 'vue'
import { getSessionId, SESSION_KEY } from '@/utils/session'
import { getSessionRequestHeaders } from '@/services/api'
import { parseJsonResponse } from '@/utils/apiResponse'
import draggable from 'vuedraggable'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { buildOrderedVideoLinks } from '@/utils/videoLinks'

const adStore = useAdCampaignStore()

// ========== 响应式状态 ==========
const variableImages = ref([])   // { filename, url }
const fixedImages = ref([])
const generatedVideos = ref([])

// 拖拽排序状态
const variableOrder = ref([])        // 当前 filename 顺序数组
const fixedOrder = ref([])
const variableDirty = ref(false)     // 是否有未保存改动
const fixedDirty = ref(false)
const isSaving = ref(false)          // 保存中锁定
const preDragSnapshot = ref({ variable: [], fixed: [] })  // 拖拽前快照，用于回滚
const lastKnownVersion = ref(0)      // 最后一次从后端同步的 version

const hasUnsavedChanges = computed(() => variableDirty.value || fixedDirty.value)

// 下载任务控制器（variable / fixed 各一个）
const downloadTasks = reactive({
    variable: { activeTaskId: null, abortController: null, isRunning: false },
    fixed:    { activeTaskId: null, abortController: null, isRunning: false }
})

// filename → 源链接 映射（用于拖拽后联动 textarea）
const filenameToUrl = { variable: {}, fixed: {} }
const variableFileInput = ref(null)
const fixedFileInput = ref(null)
const backgroundFileInput = ref(null)
const backgroundVideoFileInput = ref(null)
const musicFileInput = ref(null)

// 视频设置
const videoDuration = ref(0.7)
const rotationMode = computed({
  get: () => adStore.carouselRotationEnabled,
  set: (val) => { adStore.carouselRotationEnabled = val }
})
const guideVisible = ref(false)
const guidePinned = ref(false)
const modeHint = computed(() => {
  const groupSize = rotationMode.value ? 3 : 1
  return fixedOrder.value.length
    ? `每组${groupSize}张可变图 + 全部固定图生成一个视频`
    : `每组${groupSize}张轮流置顶，其余可变图依次跟随`
})
const generateProgress = ref(0)
const isGenerating = ref(false)

function toggleGuide() {
  guidePinned.value = !guidePinned.value
  guideVisible.value = guidePinned.value
}

function hideGuideAfterHover() {
  if (!guidePinned.value) guideVisible.value = false
}

// ========== 常用音乐列表配置（数据驱动） ==========
// 定义包含所有常用音乐的响应式数组
// 使用数据驱动方式，便于维护和扩展
const commonMusics = ref([
  // 维京系列（原有3个）
  { id: 'viking01', name: '维京音乐01', group: '维京系列', filename: 'viking01.MP3' },
  { id: 'viking02', name: '维京音乐02', group: '维京系列', filename: 'viking02.MP3' },
  { id: 'viking03', name: '维京音乐03', group: '维京系列', filename: 'viking03.MP3' },
  // 女巫系列（新增3个）
  { id: 'witch01', name: '女巫歌曲01', group: '女巫系列', filename: 'witch01.MP3' },
  { id: 'witch02', name: '女巫歌曲02', group: '女巫系列', filename: 'witch02.MP3' },
  { id: 'witch03', name: '女巫歌曲03', group: '女巫系列', filename: 'witch03.MP3' },
  // 滑雪系列（新增3个）
  { id: 'ski01', name: '滑雪歌曲01', group: '滑雪系列', filename: 'ski01.MP3' },
  { id: 'ski02', name: '滑雪歌曲02', group: '滑雪系列', filename: 'ski02.MP3' },
  { id: 'ski03', name: '滑雪歌曲03', group: '滑雪系列', filename: 'ski03.MP3' },
  // 美国250周年系列（3个，文件需放在 frontend/public/assets/music/ 并命名为下方 filename）
  { id: 'usa250_1', name: '美国250周年1', group: '美国250周年系列', filename: 'usa250_1.m4a' },
  { id: 'usa250_2', name: '美国250周年2', group: '美国250周年系列', filename: 'usa250_2.m4a' },
  { id: 'usa250_3', name: '美国250周年3', group: '美国250周年系列', filename: 'usa250_3.mp3' },
  // 维京音乐系列（BGM积累 新增3个）
  { id: 'viking_new1', name: '维京音乐-对标爆款BGM1', group: '维京音乐系列', filename: '对标爆款BGM1.mp3' },
  { id: 'viking_new2', name: '维京音乐-自己热门BGM-对标爆款BGM2-慢速', group: '维京音乐系列', filename: '自己热门BGM-对标爆款BGM2-慢速.mp3' },
  { id: 'viking_new3', name: '维京音乐-TT热门BGM-广告cpc低', group: '维京音乐系列', filename: 'TT热门BGM-广告cpc低.mp3' },
])

// 根据文件名返回 audio 的 MIME type（.m4a 用 audio/mp4，其余默认 audio/mpeg）
function getAudioMimeType(filename) {
  if (!filename) return 'audio/mpeg'
  const ext = filename.split('.').pop()?.toLowerCase()
  if (ext === 'm4a') return 'audio/mp4'
  return 'audio/mpeg'
}

// 统一生成音乐静态资源路径，兼容本地 /ronghe/ 子路径和云端部署路径
function getMusicUrl(filename) {
  return `${import.meta.env.BASE_URL}assets/music/${filename}`
}

// 计算属性：按分组组织音乐（可选，用于未来分组显示功能）
// 当 commonMusics 数据变化时，会自动重新计算
const groupedMusics = computed(() => {
  const groups = {}
  commonMusics.value.forEach(music => {
    if (!groups[music.group]) {
      groups[music.group] = []
    }
    groups[music.group].push(music)
  })
  return groups
})

// 确保初始化一定会执行，即使onMounted有问题也能执行
console.log('🎬 [VideoGeneration] 脚本开始加载...')

// 定义初始化函数
function startInitialization() {
    try {
        console.log('🎬 [VideoGeneration] 开始初始化流程...')
        
        // 先初始化同步功能（不依赖Bootstrap）
        console.log('🔄 [VideoGeneration] 初始化同步功能...')
        initSyncFeature()
        
        // Bootstrap JS 已在 main.js 中通过npm包加载，这里直接使用
        if (window.bootstrap) {
            console.log('✅ [VideoGeneration] Bootstrap JS 已加载（本地npm包），功能可用')
            initVideoGenerationPage()
        } else {
            // 如果Bootstrap未加载，等待一小段时间再试（可能是main.js还在加载中）
            console.warn('⚠️  [VideoGeneration] Bootstrap JS 未找到，等待加载...')
            setTimeout(() => {
                if (window.bootstrap) {
                    console.log('✅ [VideoGeneration] Bootstrap JS 已加载')
                    initVideoGenerationPage()
                } else {
                    console.warn('⚠️  [VideoGeneration] Bootstrap JS 加载失败，但核心功能不受影响')
                    initVideoGenerationPage()
                }
            }, 500)
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 初始化失败:', error)
    }
}

function escapeHtml(input) {
    if (input === null || input === undefined) return '';
    return String(input).replace(/[&<>"']/g, match => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[match] || match));
}

function formatDateTime(value) {
    if (!value) return '--';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString();
}

onMounted(() => {
    console.log('✅ [VideoGeneration] onMounted 钩子执行')
    startInitialization()
    
    // 监听页面刷新事件（beforeunload），在页面真正刷新时清除时间戳
    window.addEventListener('beforeunload', () => {
        console.log('🔄 [VideoGeneration] 检测到页面即将刷新，清除时间戳');
        sessionStorage.removeItem('videoGenPageLoadTime');
    });
    
    // 未保存改动防呆
    window.addEventListener('beforeunload', (e) => {
        if (hasUnsavedChanges.value) {
            e.preventDefault()
            e.returnValue = ''
        }
    });
})

// 备用初始化：如果onMounted不执行，使用DOMContentLoaded
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('✅ [VideoGeneration] DOMContentLoaded 触发，执行备用初始化')
        // 延迟一下，确保onMounted有机会先执行
        setTimeout(() => {
            if (!window.videoGenInitialized) {
                console.log('⚠️  [VideoGeneration] onMounted未执行，使用备用初始化')
                startInitialization()
                window.videoGenInitialized = true
            }
        }, 1000)
    })
} else {
    // DOM已经加载完成，延迟执行备用初始化
    setTimeout(() => {
        if (!window.videoGenInitialized) {
            console.log('⚠️  [VideoGeneration] DOM已加载，执行备用初始化')
            startInitialization()
            window.videoGenInitialized = true
        }
    }, 500)
}

onBeforeUnmount(() => {
    // 清理定时器
    if (window.syncIntervalId) {
        clearInterval(window.syncIntervalId)
        console.log('🧹 [VideoGeneration] 已清理同步定时器')
    }
})

// 初始化视频生成页面（9000端口完整功能）
function initVideoGenerationPage() {
    try {
        console.log('🔧 [VideoGeneration] 初始化视频生成页面功能...')
    checkFFmpegStatus()
    
    // 检查是否是页面刷新（而不是路由切换）
    // 使用 sessionStorage 来区分页面刷新和路由切换
    const pageLoadTime = sessionStorage.getItem('videoGenPageLoadTime');
    const isPageRefresh = !pageLoadTime; // 如果不存在时间戳，说明是页面刷新
    
    if (isPageRefresh) {
        // 页面刷新：清空数据
        console.log('🔄 [VideoGeneration] 检测到页面刷新，清空数据');
        clearAllData();
        clearAllFiles();
        // 设置时间戳，标记页面已加载
        sessionStorage.setItem('videoGenPageLoadTime', Date.now().toString());
    } else {
        // 路由切换：保留数据，只刷新显示
        console.log('🔄 [VideoGeneration] 检测到路由切换，保留数据，刷新显示');
        // 刷新图片和视频列表显示（从后端加载）
        loadImages();
        loadVideos();
    }
    
    setupDragAndDrop()
    
    // 初始化常用音乐播放功能
    initCommonMusicPlayers()
    // 初始化常用音乐"使用"功能
    initCommonMusicUseButtons()
    
    // 绑定可变部分链接输入事件
    const variableLinkInput = document.getElementById('variable-link-input');
    if (variableLinkInput) {
        // 移除旧的事件监听器（如果存在）
        const newInput = variableLinkInput.cloneNode(true);
        variableLinkInput.parentNode.replaceChild(newInput, variableLinkInput);
        // 重新绑定事件
        newInput.addEventListener('input', (e) => {
            handleVariableLinkInput(e.target.value);
        });
        console.log('✅ [VideoGeneration] 可变部分链接输入事件已绑定');
    } else {
        console.warn('⚠️  [VideoGeneration] 未找到可变部分链接输入框');
    }
    
    // 绑定固定部分链接输入事件
    const fixedLinkInput = document.getElementById('fixed-link-input');
    if (fixedLinkInput) {
        // 移除旧的事件监听器（如果存在）
        const newFixedInput = fixedLinkInput.cloneNode(true);
        fixedLinkInput.parentNode.replaceChild(newFixedInput, fixedLinkInput);
        // 重新绑定事件
        newFixedInput.addEventListener('input', (e) => {
            handleFixedLinkInput(e.target.value);
        });
        console.log('✅ [VideoGeneration] 固定部分链接输入事件已绑定');
    } else {
        console.warn('⚠️  [VideoGeneration] 未找到固定部分链接输入框');
    }
    
        console.log('✅ [VideoGeneration] 视频生成页面功能初始化完成')
        window.videoGenInitialized = true
    } catch (error) {
        console.error('❌ [VideoGeneration] 页面功能初始化失败:', error)
    }
}

// 初始化同步功能（保留广告页面同步）
function initSyncFeature() {
    try {
        console.log('🔄 [VideoGeneration] 初始化图片链接同步功能...')
        
        // 立即加载一次同步的图片链接
        console.log('📥 [VideoGeneration] 立即加载同步的图片链接...')
        loadSyncedImageLinks().catch(err => {
            console.error('❌ [VideoGeneration] 首次加载失败:', err)
        })
        
        // 定期检查同步的图片链接（每3秒检查一次）
        // 注意：如果正在下载中，定时检查会跳过，避免重复触发
        const syncInterval = setInterval(() => {
            // 如果正在自动同步中，跳过本次检查
            if (__isAutoSyncing) {
                return // 静默跳过，不输出日志
            }
            loadSyncedImageLinks().catch(err => {
                console.error('❌ [VideoGeneration] 定时检查失败:', err)
            })
        }, 2800)
        
        // 保存interval ID以便清理（如果需要）
        window.syncIntervalId = syncInterval
        
        console.log('✅ [VideoGeneration] 同步功能已启动，每2.8秒检查一次')
    } catch (error) {
        console.error('❌ [VideoGeneration] 初始化同步功能失败:', error)
    }
}

// 会话 ID 已提取到 @/utils/session.js（与 ImageStitch、广告链共享）
// 使用 import { getSessionId, SESSION_KEY } from '@/utils/session'

function sessionHeaders(extra = {}) {
    return getSessionRequestHeaders(extra)
}

// ============ 同步功能（保留广告页面同步） ============
let __isAutoSyncing = false
let __lastDownloadedSignature = ''
// 日志抑制：当状态稳定时减少日志输出
let __logSuppressCount = 0
let __lastLogState = ''
const LOG_SUPPRESS_INTERVAL = 5 // 每5次检查才输出一次日志（如果状态稳定）

// 验证URL格式
function isValidImageUrl(url) {
    if (!url || typeof url !== 'string') return false
    const trimmed = url.trim()
    if (!trimmed) return false
    // 简单的URL验证：必须以http://或https://开头，且包含图片常见扩展名或可能是图片URL
    return /^https?:\/\/.+\.(jpg|jpeg|png|gif|bmp|webp|svg)(\?.*)?$/i.test(trimmed) || 
           /^https?:\/\/.+/i.test(trimmed) // 或者只是http/https开头的URL（可能没有扩展名）
}

async function loadSyncedImageLinks() {
    try {
        // 只有在需要时才输出详细日志（每5次检查输出一次）
        const shouldLog = __logSuppressCount % LOG_SUPPRESS_INTERVAL === 0
        
        if (shouldLog) {
            console.log('🔍 [VideoGeneration] 正在检查同步的图片链接...')
        }
        
        const sessionId = encodeURIComponent(getSessionId())
        const response = await fetch(`/api/image-links?sid=${sessionId}`, {
            method: 'GET',
            headers: sessionHeaders({ 'Content-Type': 'application/json' })
        })
        
        if (!response.ok) {
            console.error('❌ [VideoGeneration] 获取图片链接失败，HTTP状态:', response.status, response.statusText)
            return
        }
        
        const data = await response.json()
        const validLinks = data.success && data.links ? data.links.filter(link => isValidImageUrl(link)) : []
        const currentLinks = JSON.stringify(validLinks)
        const currentState = `${validLinks.length}_${currentLinks.substring(0, 50)}`
        
        // 检查状态是否发生变化
        const stateChanged = currentState !== __lastLogState
        if (stateChanged) {
            // 状态变化，重置计数器并输出详细日志
            __logSuppressCount = 0
            __lastLogState = currentState
            console.log('📥 [VideoGeneration] API返回数据:', JSON.stringify(data))
            console.log('✅ [VideoGeneration] 有效图片链接:', validLinks.length, '个', validLinks.length > 0 ? validLinks : '')
        } else {
            // 状态未变化，增加计数器
            __logSuppressCount++
        }
        
        if (data.success && data.links !== undefined) {
            // 无论链接是否变化，都要检查并同步
            if (!window.lastSyncedLinks || window.lastSyncedLinks !== currentLinks) {
                if (stateChanged) {
                    console.log('🔄 [VideoGeneration] 图片链接状态发生变化')
                    console.log('🔄 [VideoGeneration] 之前:', window.lastSyncedLinks || '无')
                    console.log('🔄 [VideoGeneration] 现在:', currentLinks)
                }
                window.lastSyncedLinks = currentLinks
                
                // 如果链接为空，按需清空可变部分
                if (validLinks.length === 0) {
                    if (stateChanged) {
                        console.log('🗑️  [VideoGeneration] 链接为空')
                    }
                    // 强制重置缓存状态
                    window.lastSyncedLinks = currentLinks // 设置为 "[]"
                    const hadAutoSynced = Boolean(__lastDownloadedSignature)
                    __lastDownloadedSignature = '' // 重置下载签名

                    const syncedSection = document.getElementById('synced-images-section')
                    if (syncedSection) syncedSection.style.display = 'none'
                    if (hadAutoSynced) {
                        if (stateChanged) {
                            console.log('🧹 [VideoGeneration] 上次由同步功能写入图片，执行自动清空')
                        }
                        await clearVariableImages()
                        setTimeout(() => {
                            loadImages()
                        }, 500)
                    } else {
                        if (stateChanged) {
                            console.log('⏭️  [VideoGeneration] 当前图片来自手动上传，跳过自动清空')
                        }
                    }
                    return
                }
                
                // 有链接，显示并下载
                if (stateChanged) {
                    console.log('📸 [VideoGeneration] 显示同步的图片链接:', validLinks)
                }
                displaySyncedImageLinks(validLinks)
                
                // 检查可变部分是否已有这些图片，如果没有则自动下载
                try {
                    const imgResp = await fetch('/api/video-generation/api/images/variable', { 
                        headers: sessionHeaders() 
                    })
                    const imgData = await imgResp.json()
                    const existingImages = imgData.images || []
                    
                    if (stateChanged) {
                        console.log('📊 [VideoGeneration] 可变部分现有图片:', existingImages.length, '张')
                    }
                    
                    // 如果图片数量不匹配，或者签名校验，则触发下载
                    const signature = JSON.stringify(validLinks)
                    const needDownload = existingImages.length < validLinks.length || 
                                       __lastDownloadedSignature !== signature
                    
                    if (needDownload && !__isAutoSyncing) {
                        console.log('🔄 [VideoGeneration] 检测到新链接或图片数量不匹配')
                        console.log('🔄 [VideoGeneration] 现有图片:', existingImages.length, '张，需要:', validLinks.length, '张')
                        console.log('🔄 [VideoGeneration] 开始自动下载图片到可变部分...')
                        await downloadSyncedImagesToVariable(validLinks)
                    } else {
                        // 状态稳定时，减少日志输出
                        if (shouldLog && stateChanged) {
                            console.log('⏭️  [VideoGeneration] 图片已存在或正在下载中，刷新显示即可')
                        }
                        // 即使不需要下载，也要刷新显示
                        setTimeout(() => {
                            loadImages()
                        }, 500)
                    }
                } catch (checkError) {
                    console.warn('⚠️  [VideoGeneration] 检查可变部分失败，将尝试下载:', checkError)
                    await downloadSyncedImagesToVariable(validLinks)
                }
            } else {
                // 链接未变化，只有在需要时才输出日志
                if (shouldLog && stateChanged) {
                    console.log('✅ [VideoGeneration] 链接未变化，检查图片是否真实存在')
                }
                displaySyncedImageLinks(validLinks)
                
                // 检查可变部分是否真的存在这些图片
                try {
                    const imgResp = await fetch('/api/video-generation/api/images/variable', { 
                        headers: sessionHeaders() 
                    })
                    const imgData = await imgResp.json()
                    const existingImages = imgData.images || []
                    
                    // 只在状态变化或需要日志时输出
                    if (shouldLog && stateChanged) {
                        console.log('📊 [VideoGeneration] 链接未变化 - 可变部分现有图片:', existingImages.length, '张，期望:', validLinks.length, '张')
                    }
                    
                    // 如果图片数量不匹配，触发下载
                    if (existingImages.length < validLinks.length) {
                        // 如果正在下载中，跳过本次检查，避免重复触发
                        if (__isAutoSyncing) {
                            return // 静默返回，不输出日志
                        }
                        console.log('⚠️  [VideoGeneration] 链接未变化但图片数量不足，触发下载')
                        // 修复：existingImages可能是字符串数组或对象数组，需要正确处理
                        const imageNames = existingImages.map(img => {
                            if (typeof img === 'string') return img
                            return img.filename || img.name || String(img)
                        })
                        console.log('⚠️  [VideoGeneration] 当前图片列表:', imageNames)
                        await downloadSyncedImagesToVariable(validLinks)
                    } else {
                        // 状态稳定时，减少日志输出
                        // 链接为空时不输出任何日志，避免刷屏
                        if (validLinks.length === 0) {
                            // 完全静默，不输出日志
                        } else if (shouldLog && stateChanged) {
                            console.log('✅ [VideoGeneration] 图片已存在，仅刷新显示')
                        }
                        setTimeout(() => {
                            loadImages()
                        }, 500)
                    }
                } catch (checkError) {
                    console.warn('⚠️  [VideoGeneration] 检查图片存在性失败，刷新显示:', checkError)
                    setTimeout(() => {
                        loadImages()
                    }, 500)
                }
            }
        } else if (stateChanged) {
            // 只在状态变化时输出错误日志
            console.log('⚠️  [VideoGeneration] API返回数据格式异常:', data)
        }
    } catch (error) {
        console.error('❌ 加载同步图片链接失败:', error)
        console.error('错误详情:', error.message, error.stack)
    }
}

// 显示同步的图片链接
function displaySyncedImageLinks(links) {
    const syncedSection = document.getElementById('synced-images-section')
    const syncedList = document.getElementById('synced-images-list')
    
    if (!syncedSection || !syncedList) return
    
    if (links && links.length > 0) {
        syncedSection.style.display = 'block'
        syncedList.innerHTML = links.map((link, index) => {
            // 从链接中提取图片名或使用序号
            const linkText = link.length > 80 ? link.substring(0, 80) + '...' : link
            // 尝试从URL中提取文件名
            const fileName = link.split('/').pop() || `图片${index + 1}`
            const displayName = fileName.length > 30 ? fileName.substring(0, 30) + '...' : fileName
            
            return `
                <div class="d-flex align-items-center mb-2 p-2 bg-white rounded border">
                    <span class="badge bg-primary me-2">${index + 1}</span>
                    <div class="flex-grow-1">
                        <small class="d-block text-break" title="${link}">${linkText}</small>
                        <small class="text-muted">文件名: ${displayName}</small>
                    </div>
                </div>
            `
        }).join('')
    } else {
        syncedSection.style.display = 'none'
    }
}

// 更新下载进度显示
function updateDownloadProgress(current, total, isCompleted = false) {
    const progressContainer = document.getElementById('variable-download-progress')
    const progressBar = document.getElementById('variable-download-progress-bar')
    const progressText = document.getElementById('variable-download-text')
    
    if (!progressContainer || !progressBar || !progressText) return
    
    if (total === 0 || isCompleted) {
        // 下载完成，隐藏进度条
        progressContainer.style.display = 'none'
        return
    }
    
    // 显示进度条
    progressContainer.style.display = 'block'
    
    // 计算进度百分比
    const percentage = Math.round((current / total) * 100)
    
    // 更新进度条
    progressBar.style.width = `${percentage}%`
    progressBar.setAttribute('aria-valuenow', percentage)
    progressBar.setAttribute('aria-valuemin', 0)
    progressBar.setAttribute('aria-valuemax', 100)
    
    // 更新文字
    if (current < total) {
        progressText.textContent = `正在下载图片 ${current}/${total}`
    } else {
        progressText.textContent = `下载完成！共 ${total} 张图片`
    }
}

async function downloadSyncedImagesToVariable(imageLinks) {
    if (!imageLinks || imageLinks.length === 0) return
    if (__isAutoSyncing) {
        console.log('⏭️ 跳过：已有自动同步在进行中')
        return
    }
    __isAutoSyncing = true
    const signature = JSON.stringify(imageLinks)

    console.log('🔄 开始自动下载同步图片到可变部分:', imageLinks)
    
    // 显示进度条初始状态
    updateDownloadProgress(0, imageLinks.length)
    
    // 先清空可变部分，确保没有残留图片
    try {
        console.log('🗑️  [VideoGeneration] 先清空可变部分，准备下载新图片...')
        const clearResp = await fetch('/api/video-generation/api/clear-images', {
            method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({ folder_type: 'variable' })
        })
        const clearResult = await clearResp.json()
        
        // 等待清空完成
        await new Promise(resolve => setTimeout(resolve, 500))
        
        // 验证清空是否成功
        if (clearResp.ok && clearResult.success) {
            console.log('✅ [VideoGeneration] 可变部分清空成功，准备下载新图片')
            
            // 再次验证：检查是否真的清空了
            const verifyResp = await fetch('/api/video-generation/api/images/variable', { 
                headers: sessionHeaders() 
            })
            const verifyData = await verifyResp.json()
            const remainingImages = verifyData.images || []
            
            if (remainingImages.length > 0) {
                console.warn(`⚠️  [VideoGeneration] 清空后仍有 ${remainingImages.length} 张图片，强制再次清空`)
                // 再次清空
                await fetch('/api/video-generation/api/clear-images', {
                    method: 'POST',
                    headers: sessionHeaders({'Content-Type': 'application/json'}),
                    body: JSON.stringify({ folder_type: 'variable' })
                })
                await new Promise(resolve => setTimeout(resolve, 300))
            }
        } else {
            console.warn('⚠️  [VideoGeneration] 清空失败但继续下载:', clearResult.error)
        }
    } catch (error) {
        console.warn('⚠️  [VideoGeneration] 清空可变部分失败（继续下载）:', error)
    }
    
    let successCount = 0
    let failedLinks = []
    let processedCount = 0 // 已处理的图片数量（包括跳过和失败的）
    
    try {
        // 处理链接：去除开头的@符号
        const processedLinks = imageLinks.map(link => {
            const trimmed = link.trim();
            return trimmed.startsWith('@') ? trimmed.substring(1).trim() : trimmed;
        });
        
        // 计算有效链接数量
        const validLinks = processedLinks.filter(link => link && link.trim() && isValidImageUrl(link))
        const totalValid = validLinks.length
        
        // 逐个下载图片（按输入顺序）
        let validIndex = 0;  // 有效链接的序号（跳过无效链接后重新计数）
        for (let i = 0; i < processedLinks.length; i++) {
            const link = processedLinks[i]
            if (!link || !link.trim() || !isValidImageUrl(link)) {
                console.warn(`⏭️ 跳过无效链接: ${link}`)
                processedCount++
                updateDownloadProgress(processedCount, processedLinks.length)
                continue
            }
            
            validIndex++;  // 只有有效链接才增加序号
            
            try {
                console.log(`📥 正在下载图片 ${validIndex}/${totalValid}: ${link.substring(0, 60)}...`)
                
                const resp = await fetch('/api/download-and-sync', {
                    method: 'POST',
                    headers: sessionHeaders({ 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ 
                        url: link.trim(),
                        order: validIndex  // 传递序号，用于文件名排序
                    })
                })
                
                const result = await resp.json()
                
                if (resp.ok && result.success) {
                    successCount++
                    console.log(`✅ 已保存到可变部分: ${link.substring(0, 60)}...`)
                } else {
                    failedLinks.push(link)
                    console.warn(`❌ 下载失败: ${link.substring(0, 60)}... - ${result.error || '未知错误'}`)
                }
                
                processedCount++
                // 更新进度条
                updateDownloadProgress(processedCount, processedLinks.length)
                
                // 每个图片下载后稍作延迟，避免服务器压力
                if (i < processedLinks.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 350))
                }
            } catch (error) {
                failedLinks.push(link)
                processedCount++
                updateDownloadProgress(processedCount, processedLinks.length)
                console.warn(`❌ 下载异常: ${link.substring(0, 60)}... - ${error.message}`)
            }
        }
        
        console.log(`📊 下载完成: 成功 ${successCount}/${processedLinks.length} 个`)
        if (failedLinks.length > 0) {
            console.warn(`⚠️  失败 ${failedLinks.length} 个链接:`, failedLinks)
        }
        
        // 更新进度条显示完成状态（短暂显示完成信息）
        updateDownloadProgress(processedCount, imageLinks.length, false)
        
        __lastDownloadedSignature = signature
        
        // 下载完成后，等待服务器保存，然后多次尝试加载图片列表
        console.log('⏳ 等待服务器保存图片...')
        let loadedSuccess = false
        for (let i = 0; i < 6; i++) {
            await new Promise(resolve => setTimeout(resolve, 550))
            console.log(`🔄 尝试加载图片列表 (${i + 1}/6)...`)
            await loadImages()
            
            // 检查是否加载成功
            try {
                const checkResp = await fetch('/api/video-generation/api/images/variable', { 
                    headers: sessionHeaders() 
                })
                const checkData = await checkResp.json()
                // 修复：正确处理字符串数组或对象数组
                const images = checkData.images || []
                const loadedCount = Array.isArray(images) ? images.length : 0
                
                if (loadedCount >= successCount) {
                    console.log(`✅ 图片列表加载成功，共 ${loadedCount} 张图片`)
                    loadedSuccess = true
                    // 显示成功提示
                    if (successCount > 0) {
                        showAlert('success', `成功下载 ${successCount} 张图片到可变部分`)
                    }
                    break
                } else {
                    console.log(`⏳ 图片还在保存中，已加载 ${loadedCount} 张，期望 ${successCount} 张`)
                }
            } catch (e) {
                console.warn('检查图片列表失败:', e)
            }
        }
        
        if (!loadedSuccess && successCount > 0) {
            console.warn('⚠️  图片可能还在保存中，请稍后刷新查看')
        }
        
        // 延迟2秒后隐藏进度条，让用户看到完成信息
        setTimeout(() => {
            updateDownloadProgress(0, 0, true)
        }, 2000)
        
    } finally {
        __isAutoSyncing = false
    }
}

async function clearVariableImages() {
    try {
        // 清空时隐藏进度条
        updateDownloadProgress(0, 0, true)
        
        console.log('🗑️  [VideoGeneration] 调用清空可变部分接口...')
        const response = await fetch('/api/video-generation/api/clear-images', {
            method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({ folder_type: 'variable' })
        })
        const result = await response.json()
        if (response.ok && result.success) {
            console.log('✅ [VideoGeneration] 可变部分清空成功')
        } else {
            console.warn('⚠️  [VideoGeneration] 可变部分清空失败:', result.error)
        }
    } catch (error) {
        console.warn('❌ [VideoGeneration] 清空可变部分异常:', error)
    }
}

// ========== 可变部分图片链接输入处理（仅支持图片链接）==========
let variableLinkInputTimer = null;

// ========== 固定部分图片链接输入处理（仅支持图片链接）==========
let fixedLinkInputTimer = null;

// 手动触发可变部分链接识别与下载
function manualDownloadVariableLinks() {
    const task = downloadTasks.variable
    if (task.abortController) { task.abortController.abort() }
    task.abortController = new AbortController()
    task.activeTaskId = Date.now()
    forceFullDownload('variable', task.abortController.signal, task.activeTaskId)
}

// 手动触发固定部分链接识别与下载
function manualDownloadFixedLinks() {
    const task = downloadTasks.fixed
    if (task.abortController) { task.abortController.abort() }
    task.abortController = new AbortController()
    task.activeTaskId = Date.now()
    forceFullDownload('fixed', task.abortController.signal, task.activeTaskId)
}

// 重启识别下载任务（取消旧任务 + 启动新任务）
function restartRecognitionTask(slot, startFn) {
    const task = downloadTasks[slot]
    
    // 取消旧任务
    if (task.abortController) {
        task.abortController.abort()
        task.abortController = null
    }
    // 失效旧 taskId
    task.activeTaskId = null
    task.isRunning = false
    
    // 清除对应进度条
    const prefix = slot === 'variable' ? 'variable' : 'fixed'
    const progressContainer = document.getElementById(`${prefix}-link-download-progress`)
    const progressBar = document.getElementById(`${prefix}-link-download-progress-bar`)
    const progressPercent = document.getElementById(`${prefix}-link-download-percent`)
    if (progressContainer) {
        progressContainer.style.display = 'none'
    }
    if (progressBar) {
        progressBar.style.width = '0%'
    }
    if (progressPercent) {
        progressPercent.textContent = '0%'
    }
    
    // 创建新任务
    task.activeTaskId = Date.now()
    task.abortController = new AbortController()
    task.isRunning = true
    
    showAlert('info', `已开始${slot === 'variable' ? '可变' : '固定'}部分图片识别下载`)
    startFn()
}

// 处理可变部分链接的核心逻辑（提取出来供复用）
async function processVariableLinks(linkText, taskId = null) {
    const effectiveTaskId = taskId || downloadTasks.variable.activeTaskId
    const slot = 'variable'

    const textarea = document.getElementById('variable-link-input');
    const latestLinkText = textarea ? textarea.value.trim() : linkText;

    if (!latestLinkText || !latestLinkText.trim()) {
        // textarea 为空时，删除所有对应图片
        const existingFilenames = Object.keys(filenameToUrl[slot])
        if (existingFilenames.length > 0) {
            console.log(`🗑️ [VideoGeneration] 可变部分链接已清空，删除 ${existingFilenames.length} 张对应图片`)
            for (const filename of existingFilenames) {
                try {
                    await fetch('/api/video-generation/api/delete-image', {
                        method: 'POST',
                        headers: sessionHeaders({'Content-Type': 'application/json'}),
                        body: JSON.stringify({filename, folder_type: slot})
                    })
                    delete filenameToUrl[slot][filename]
                } catch (e) { console.warn('删除旧图片失败:', filename, e) }
            }
            await loadImages()
        }
        return;
    }

    const links = latestLinkText.split(/[\s\n,，、]+/)
        .map(l => l.trim())
        .map(l => l.startsWith('@') ? l.substring(1).trim() : l)
        .filter(Boolean);
    if (links.length === 0) return;

    const imageLinks = [];
    const skippedLinks = [];
    for (const link of links) {
        if (detectImageLinkType(link) === 'image') imageLinks.push(link);
        else skippedLinks.push(link);
    }
    if (skippedLinks.length > 0) {
        showAlert('warning', `已跳过 ${skippedLinks.length} 个非图片链接（仅支持图片链接）`);
    }
    if (imageLinks.length === 0) return;

    console.log('📥 [VideoGeneration] 检测到可变部分链接输入:', imageLinks);

    // 构建 URL → oldFilename 映射
    const urlToFilename = {}
    for (const [filename, url] of Object.entries(filenameToUrl[slot])) {
        urlToFilename[url] = filename
    }
    const existingUrls = new Set(Object.keys(urlToFilename))
    const textareaUrls = new Set(imageLinks)

    // 检查是否有实际变化
    const hasNewUrls = imageLinks.some(u => !existingUrls.has(u))
    const hasRemovedUrls = [...existingUrls].some(u => !textareaUrls.has(u))
    const orderChanged = !hasNewUrls && !hasRemovedUrls && imageLinks.join(',') !== Object.values(filenameToUrl[slot]).join(',')
    if (!hasNewUrls && !hasRemovedUrls && !orderChanged) return

    // 删除已移除的链接对应的图片
    const urlsToDelete = [...existingUrls].filter(u => !textareaUrls.has(u))
    for (const url of urlsToDelete) {
        const filename = urlToFilename[url]
        try {
            await fetch('/api/video-generation/api/delete-image', {
                method: 'POST',
                headers: sessionHeaders({'Content-Type': 'application/json'}),
                body: JSON.stringify({filename, folder_type: slot})
            })
            delete filenameToUrl[slot][filename]
        } catch (e) { console.warn('删除旧图片失败:', filename, e) }
    }

    // 只下载新链接
    const urlsToDownload = imageLinks.filter(u => !existingUrls.has(u))
    let downloadedFilenames = {}
    if (urlsToDownload.length > 0) {
        const progressContainer = document.getElementById('variable-link-download-progress');
        const progressBar = document.getElementById('variable-link-download-progress-bar');
        const progressText = document.getElementById('variable-link-download-text');
        const progressPercent = document.getElementById('variable-link-download-percent');
        if (progressContainer) progressContainer.style.display = 'block';
        if (progressBar) progressBar.style.width = '0%';
        if (progressPercent) progressPercent.textContent = '0%';

        let successCount = 0, failCount = 0
        for (let i = 0; i < urlsToDownload.length; i++) {
            if (effectiveTaskId !== downloadTasks.variable.activeTaskId) return
            const pct = Math.round(((i + 1) / urlsToDownload.length) * 100)
            if (progressText) progressText.textContent = `正在下载第 ${i + 1} / ${urlsToDownload.length} 个图片链接...`;
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressPercent) progressPercent.textContent = pct + '%';

            try {
                const result = await downloadImageToVariable(urlsToDownload[i], null) // 不传 order，后续统一重排
                if (result && result.success) {
                    successCount++
                    if (result.filename) downloadedFilenames[urlsToDownload[i]] = result.filename
                } else { failCount++ }
            } catch (e) { failCount++ }
            await new Promise(r => setTimeout(r, 300))
        }

        if (progressBar) progressBar.style.width = '100%';
        if (progressPercent) progressPercent.textContent = '100%';
        setTimeout(() => { if (progressContainer) progressContainer.style.display = 'none' }, 2000);
        if (successCount > 0) showAlert('success', `成功下载 ${successCount} 张图片到可变部分`);
        if (failCount > 0) showAlert('warning', `${failCount} 张图片下载失败`);
    }

    // 刷新列表获取最新文件名
    await loadImages()

    // 构建目标顺序：按 textarea 中的 URL 顺序排列文件名
    const currentFilenameOrder = variableOrder.value.map(i => i.filename)
    const targetOrder = []
    const used = new Set()
    for (const url of imageLinks) {
        // 尝试匹配：新下载的 / 已存在的
        let matched = downloadedFilenames[url] || urlToFilename[url]
        if (matched && currentFilenameOrder.includes(matched) && !used.has(matched)) {
            targetOrder.push(matched)
            used.add(matched)
        }
    }
    // 追加任何未被匹配的（手动上传的图片，保持原顺序）
    for (const fn of currentFilenameOrder) {
        if (!used.has(fn)) {
            targetOrder.push(fn)
            used.add(fn)
        }
    }

    if (targetOrder.length > 0) {
        try {
            await fetch('/api/video-generation/api/reorder-images', {
                method: 'POST',
                headers: sessionHeaders({'Content-Type': 'application/json'}),
                body: JSON.stringify({
                    slot,
                    client_version: lastKnownVersion.value,
                    order: targetOrder
                })
            })
        } catch (e) { console.warn('重排失败:', e) }
    }

    await loadImages()
    rebuildFilenameToUrl(slot)
    variableDirty.value = false
}
function handleVariableLinkInput(linkText, immediate = false) {
    // 清除旧的防抖定时器
    if (variableLinkInputTimer) {
        clearTimeout(variableLinkInputTimer);
        variableLinkInputTimer = null;
    }
    // 如果正在保存顺序，跳过自动同步
    if (window.__syncPaused) return
    
    // 如果 immediate=true，立即执行；否则使用防抖
    if (immediate) {
        processVariableLinks(linkText);
    } else {
        variableLinkInputTimer = setTimeout(async () => {
            await processVariableLinks(linkText);
        }, 800);  // 800ms防抖
    }
}

// 检测链接是否为图片链接（仅用于可变部分输入栏）
function detectImageLinkType(link) {
    if (!link || typeof link !== 'string') {
        return 'unknown';
    }
    
    const lowerLink = link.toLowerCase();
    
    // 检测视频文件扩展名（如果是视频，返回'video'，表示跳过）
    const videoFileExts = /\.(mp4|mov|avi|mkv|wmv|flv|webm|m4v|3gp|ogv|mpeg|mpg|f4v|rm|rmvb|asf|ts|mts|m2ts)(\?.*)?$/i;
    
    // 检测视频平台域名（如果是视频平台，返回'video'，表示跳过）
    const videoPlatforms = /(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|douyin\.com|bilibili\.com|dailymotion\.com|facebook\.com\/watch|instagram\.com\/(p|reel))/i;
    
    if (videoFileExts.test(lowerLink) || videoPlatforms.test(lowerLink)) {
        return 'video';  // 视频链接，跳过处理
    }
    
    // 检测图片文件扩展名
    const imageFileExtensions = /\.(jpg|jpeg|png|gif|bmp|webp|svg|tiff|tif|ico|heic|heif|avif|jp2|j2k|jpf|jpx|jpm|mj2)(\?.*)?$/i;
    
    if (imageFileExtensions.test(lowerLink)) {
        return 'image';  // 图片链接，处理
    }
    
    // 未知类型，默认按图片处理（尝试下载，如果失败就算了）
    return 'image';
}

// 下载图片到可变部分
async function downloadImageToVariable(imageUrl, orderIndex = null) {
    try {
        const response = await fetch('/api/video-generation/api/download-image', {
            method: 'POST',
            headers: sessionHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ 
                url: imageUrl.trim(),
                folder_type: 'variable',  // 下载到可变部分
                order: orderIndex  // 传递序号，用于文件名排序
            })
        });
        
        // 检查响应是否为 JSON
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
            const text = await response.text();
            console.error('❌ [VideoGeneration] 响应不是 JSON:', text);
            return { success: false };
        }
        
        const result = await response.json();
        if (result.success) {
            console.log('✅ [VideoGeneration] 图片已下载到可变部分:', imageUrl);
            if (result.filename) {
                filenameToUrl.variable[result.filename] = imageUrl.trim()
            }
            return { success: true, filename: result.filename };
        } else {
            console.error('❌ [VideoGeneration] 图片下载失败:', imageUrl, result.error || result.message);
            return { success: false };
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 图片下载异常:', imageUrl, error);
        if (error.message && error.message.includes('JSON')) {
            console.error('❌ [VideoGeneration] 服务器返回了非 JSON 响应，可能是服务器错误');
        }
        return { success: false };
    }
}

// 处理固定部分链接的核心逻辑（提取出来供复用）
async function processFixedLinks(linkText, taskId = null) {
    const effectiveFixedTaskId = taskId || downloadTasks.fixed.activeTaskId
    const slot = 'fixed'

    const textarea = document.getElementById('fixed-link-input');
    const latestLinkText = textarea ? textarea.value.trim() : linkText;

    if (!latestLinkText || !latestLinkText.trim()) {
        const existingFilenames = Object.keys(filenameToUrl[slot])
        if (existingFilenames.length > 0) {
            console.log(`🗑️ [VideoGeneration] 固定部分链接已清空，删除 ${existingFilenames.length} 张对应图片`)
            for (const filename of existingFilenames) {
                try {
                    await fetch('/api/video-generation/api/delete-image', {
                        method: 'POST',
                        headers: sessionHeaders({'Content-Type': 'application/json'}),
                        body: JSON.stringify({filename, folder_type: slot})
                    })
                    delete filenameToUrl[slot][filename]
                } catch (e) { console.warn('删除旧图片失败:', filename, e) }
            }
            await loadImages()
        }
        return;
    }

    const links = latestLinkText.split(/[\s\n,，、]+/).map(l => l.trim()).filter(Boolean);
    if (links.length === 0) return;

    const imageLinks = [];
    const skippedLinks = [];
    for (const link of links) {
        if (detectImageLinkType(link) === 'image') imageLinks.push(link);
        else skippedLinks.push(link);
    }
    if (skippedLinks.length > 0) showAlert('warning', `已跳过 ${skippedLinks.length} 个非图片链接（仅支持图片链接）`);
    if (imageLinks.length === 0) return;

    console.log('📥 [VideoGeneration] 检测到固定部分链接输入:', imageLinks);

    const urlToFilename = {}
    for (const [filename, url] of Object.entries(filenameToUrl[slot])) {
        urlToFilename[url] = filename
    }
    const existingUrls = new Set(Object.keys(urlToFilename))
    const textareaUrls = new Set(imageLinks)

    const hasNewUrls = imageLinks.some(u => !existingUrls.has(u))
    const hasRemovedUrls = [...existingUrls].some(u => !textareaUrls.has(u))
    const orderChanged = !hasNewUrls && !hasRemovedUrls && imageLinks.join(',') !== Object.values(filenameToUrl[slot]).join(',')
    if (!hasNewUrls && !hasRemovedUrls && !orderChanged) return

    const urlsToDelete = [...existingUrls].filter(u => !textareaUrls.has(u))
    for (const url of urlsToDelete) {
        const filename = urlToFilename[url]
        try {
            await fetch('/api/video-generation/api/delete-image', {
                method: 'POST',
                headers: sessionHeaders({'Content-Type': 'application/json'}),
                body: JSON.stringify({filename, folder_type: slot})
            })
            delete filenameToUrl[slot][filename]
        } catch (e) { console.warn('删除旧图片失败:', filename, e) }
    }

    const urlsToDownload = imageLinks.filter(u => !existingUrls.has(u))
    let downloadedFilenames = {}
    if (urlsToDownload.length > 0) {
        const progressContainer = document.getElementById('fixed-link-download-progress');
        const progressBar = document.getElementById('fixed-link-download-progress-bar');
        const progressText = document.getElementById('fixed-link-download-text');
        const progressPercent = document.getElementById('fixed-link-download-percent');
        if (progressContainer) progressContainer.style.display = 'block';
        if (progressBar) progressBar.style.width = '0%';
        if (progressPercent) progressPercent.textContent = '0%';

        let successCount = 0, failCount = 0
        for (let i = 0; i < urlsToDownload.length; i++) {
            if (effectiveFixedTaskId !== downloadTasks.fixed.activeTaskId) return
            const pct = Math.round(((i + 1) / urlsToDownload.length) * 100)
            if (progressText) progressText.textContent = `正在下载第 ${i + 1} / ${urlsToDownload.length} 个图片链接...`;
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressPercent) progressPercent.textContent = pct + '%';

            try {
                const result = await downloadImageToFixed(urlsToDownload[i], null)
                if (result && result.success) {
                    successCount++
                    if (result.filename) downloadedFilenames[urlsToDownload[i]] = result.filename
                } else { failCount++ }
            } catch (e) { failCount++ }
            await new Promise(r => setTimeout(r, 300))
        }

        if (progressBar) progressBar.style.width = '100%';
        if (progressPercent) progressPercent.textContent = '100%';
        setTimeout(() => { if (progressContainer) progressContainer.style.display = 'none' }, 2000);
        if (successCount > 0) showAlert('success', `成功下载 ${successCount} 张图片到固定部分`);
        if (failCount > 0) showAlert('warning', `${failCount} 张图片下载失败`);
    }

    await loadImages()

    const currentFilenameOrder = fixedOrder.value.map(i => i.filename)
    const targetOrder = []
    const used = new Set()
    for (const url of imageLinks) {
        let matched = downloadedFilenames[url] || urlToFilename[url]
        if (matched && currentFilenameOrder.includes(matched) && !used.has(matched)) {
            targetOrder.push(matched)
            used.add(matched)
        }
    }
    for (const fn of currentFilenameOrder) {
        if (!used.has(fn)) { targetOrder.push(fn); used.add(fn) }
    }

    if (targetOrder.length > 0) {
        try {
            await fetch('/api/video-generation/api/reorder-images', {
                method: 'POST',
                headers: sessionHeaders({'Content-Type': 'application/json'}),
                body: JSON.stringify({ slot, client_version: lastKnownVersion.value, order: targetOrder.map(fn => stripAllPrefixes(fn)) })
            })
        } catch (e) { console.warn('重排失败:', e) }
    }

    await loadImages()
    rebuildFilenameToUrl(slot)
    fixedDirty.value = false
}

// 处理固定部分链接输入（仅处理图片链接）
function handleFixedLinkInput(linkText, immediate = false) {
    // 清除旧的防抖定时器
    if (fixedLinkInputTimer) {
        clearTimeout(fixedLinkInputTimer);
        fixedLinkInputTimer = null;
    }
    // 如果正在保存顺序，跳过自动同步
    if (window.__syncPaused) return
    
    // 如果 immediate=true，立即执行；否则使用防抖
    if (immediate) {
        processFixedLinks(linkText);
    } else {
        fixedLinkInputTimer = setTimeout(async () => {
            await processFixedLinks(linkText);
        }, 800);  // 800ms防抖
    }
}

// 下载图片到固定部分
async function downloadImageToFixed(imageUrl, orderIndex = null) {
    try {
        const response = await fetch('/api/video-generation/api/download-image', {
            method: 'POST',
            headers: sessionHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ 
                url: imageUrl.trim(),
                folder_type: 'fixed',  // 下载到固定部分
                order: orderIndex  // 传递序号，用于文件名排序
            })
        });
        
        const result = await response.json();
        if (result.success) {
            console.log('✅ [VideoGeneration] 图片已下载到固定部分:', imageUrl, orderIndex !== null ? `(序号: ${orderIndex})` : '');
            if (result.filename) {
                filenameToUrl.fixed[result.filename] = imageUrl.trim()
            }
            return { success: true, filename: result.filename };
        } else {
            console.error('❌ [VideoGeneration] 图片下载失败:', imageUrl, result.error);
            return { success: false };
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 图片下载异常:', imageUrl, error);
        return { success: false };
    }
}
// ============ 同步功能结束 ============

// ============ 9000端口完整功能 ============
// 全局变量
let currentGeneratedVideos = [];  // 保存当前生成的视频列表，用于一键下载
let currentListedVideos = [];     // 保存 OSS 视频列表，用于列表下载

// 检查FFmpeg状态
async function checkFFmpegStatus() {
    try {
        const response = await fetch('/api/video-generation/api/check-ffmpeg', {
            headers: sessionHeaders()
        });
        const data = await parseJsonResponse(response, '检查 FFmpeg 状态');
        const statusElement = document.getElementById('ffmpeg-status');
        
        if (statusElement) {
            if (data.installed) {
                statusElement.innerHTML = '<span class="status-indicator status-success"></span>FFmpeg 已安装';
            } else {
                statusElement.innerHTML = '<span class="status-indicator status-danger"></span>FFmpeg 未安装';
            }
        }
    } catch (error) {
        console.error('检查FFmpeg状态失败:', error);
        const statusElement = document.getElementById('ffmpeg-status');
        if (statusElement) {
            statusElement.innerHTML = '<span class="status-indicator status-danger"></span>无法连接视频服务';
        }
        showAlert('danger', '无法连接视频服务，请确认 18091 端口的视频生成服务已启动。');
    }
}

// 设置拖拽上传
function setupDragAndDrop() {
    const uploadAreas = document.querySelectorAll('.upload-area');
    uploadAreas.forEach(area => {
        area.addEventListener('dragover', (e) => {
            e.preventDefault();
            area.classList.add('dragover');
        });
        
        area.addEventListener('dragleave', () => {
            area.classList.remove('dragover');
        });
        
        area.addEventListener('drop', (e) => {
            e.preventDefault();
            area.classList.remove('dragover');
            
            const files = e.dataTransfer.files;
            const folderType = area.getAttribute('data-folder-type');
            if (!folderType) return;
            uploadFiles(folderType, files);
        });
    });
}

// 上传文件
async function uploadFiles(folderType, source = null) {
    let files = null
    // source 可能是 Event 对象（来自 @change）或 FileList（来自拖拽）
    if (source instanceof Event || (source && source.target)) {
        files = source.target?.files || source.files || null
    } else if (source instanceof FileList || (source && source.length !== undefined && source[0] instanceof File)) {
        files = source
    }
  
    if (!files || files.length === 0) return;
  
    const formData = new FormData();
    for (let file of files) {
        formData.append('files', file);
    }
    formData.append('folder_type', folderType);
  
    try {
        const response = await fetch('/api/video-generation/api/upload', {
            method: 'POST',
            headers: sessionHeaders(),
            body: formData
        });
    
        // 检查响应是否为 JSON
        const contentType = response.headers.get('content-type');
        let data;
        
        if (contentType && contentType.includes('application/json')) {
            data = await response.json();
        } else {
            // 如果不是 JSON，尝试读取文本
            const text = await response.text();
            console.error('❌ [VideoGeneration] 上传响应不是 JSON:', text);
            showAlert('danger', `上传失败: 服务器返回了无效响应 (HTTP ${response.status})`);
            return;
        }
        
        if (response.ok) {
            addImages(folderType, data.uploaded || []);
            showAlert('success', `成功上传 ${(data.uploaded || []).length} 个文件`);
            // 上传成功后刷新图片列表，确保后端状态同步
            setTimeout(() => {
                loadImages();
            }, 500);
        } else {
            const errorMsg = data.error || data.message || '上传失败';
            showAlert('danger', errorMsg);
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 上传异常:', error);
        // 如果是 JSON 解析错误，提供更友好的提示
        if (error.message && error.message.includes('JSON')) {
            showAlert('danger', '上传失败: 服务器返回了无效响应，请检查服务器状态');
        } else {
            showAlert('danger', '上传失败: ' + error.message);
        }
    }
}

// 加载图片
async function loadImages() {
    try {
        const [variableResponse, fixedResponse] = await Promise.all([
            fetch('/api/video-generation/api/images/variable', { headers: sessionHeaders() }),
            fetch('/api/video-generation/api/images/fixed', { headers: sessionHeaders() })
        ]);
        
        // 检查响应是否为 JSON
        let variableData, fixedData;
        
        const variableContentType = variableResponse.headers.get('content-type');
        if (variableContentType && variableContentType.includes('application/json')) {
            variableData = await variableResponse.json();
        } else {
            console.error('❌ [VideoGeneration] 可变部分响应不是 JSON');
            variableData = { images: [] };
        }
        
        const fixedContentType = fixedResponse.headers.get('content-type');
        if (fixedContentType && fixedContentType.includes('application/json')) {
            fixedData = await fixedResponse.json();
        } else {
            console.error('❌ [VideoGeneration] 固定部分响应不是 JSON');
            fixedData = { images: [] };
        }
        
        // 减少日志输出频率 - 只在需要时输出（每5次检查输出一次）
        if (__logSuppressCount % LOG_SUPPRESS_INTERVAL === 0) {
            console.log('📥 加载图片列表 - 可变部分:', variableData.images?.length || 0, '张')
            console.log('📥 加载图片列表 - 固定部分:', fixedData.images?.length || 0, '张')
        }
        
        displayImages('variable', variableData.images || []);
        displayImages('fixed', fixedData.images || []);
        
        // 同步后端 version（取可变和固定中较大的，两者应一致）
        const v = Math.max(variableData.version || 0, fixedData.version || 0)
        if (v > 0) lastKnownVersion.value = v
    } catch (error) {
        console.error('❌ 加载图片失败:', error);
        // 如果是 JSON 解析错误，提供更友好的提示
        if (error.message && error.message.includes('JSON')) {
            console.error('❌ [VideoGeneration] 服务器返回了非 JSON 响应，可能是服务器错误');
        }
    }
}

// 上传背景音乐
async function uploadMusic(event) {
    const file = event?.target?.files?.[0] || musicFileInput.value?.files?.[0];
    if (!file) {
        console.warn('⚠️  [VideoGeneration] 未选择音乐文件');
        return;
    }
    
    console.log(`🎵 [VideoGeneration] 开始上传背景音乐: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`);
    
    const formData = new FormData();
    formData.append('music', file);
    
    try {
        const response = await fetch('/api/video-generation/api/upload-music', {
            method: 'POST',
            headers: sessionHeaders(),
            body: formData
        });
        
        // 检查响应是否为 JSON
        const contentType = response.headers.get('content-type');
        let result;
        
        if (contentType && contentType.includes('application/json')) {
            result = await response.json();
        } else {
            // 如果不是 JSON，尝试读取文本
            const text = await response.text();
            console.error('❌ [VideoGeneration] 音乐上传响应不是 JSON:', text);
            showAlert('danger', `音乐上传失败: 服务器返回了无效响应 (HTTP ${response.status})`);
            return;
        }
        
        console.log(`📥 [VideoGeneration] 音乐上传响应:`, result);
        
        if (response.ok && result.success) {
            console.log(`✅ [VideoGeneration] 音乐上传成功: ${result.filename}`);
            document.getElementById('music-filename').textContent = result.filename;
            document.getElementById('music-info').style.display = 'block';
            showAlert('success', `背景音乐上传成功: ${result.filename}`);
        } else {
            const errorMsg = result.error || result.message || '音乐上传失败';
            console.error(`❌ [VideoGeneration] 音乐上传失败: ${errorMsg}`);
            showAlert('danger', `音乐上传失败: ${errorMsg}`);
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 音乐上传异常:', error);
        // 如果是 JSON 解析错误，提供更友好的提示
        if (error.message && error.message.includes('JSON')) {
            showAlert('danger', '音乐上传失败: 服务器返回了无效响应，请检查服务器状态');
        } else {
            showAlert('danger', '音乐上传失败: ' + error.message);
        }
    }
}

// 移除背景音乐
function removeMusic() {
    document.getElementById('music-file').value = '';
    document.getElementById('music-info').style.display = 'none';
}

// ========== 常用音乐播放功能 ==========
// 全局变量：跟踪当前播放的音乐ID
let currentPlayingMusicId = null;

/**
 * 播放/暂停常用音乐（互斥播放：一个播放时自动暂停其他）
 * @param {string} musicId - 音乐ID（如 'viking01'）
 */
function toggleCommonMusic(musicId) {
    try {
        console.log(`🎵 [VideoGeneration] 切换音乐播放状态: ${musicId}`);
        
        // 获取对应的 audio 元素和按钮
        const audioId = `audio-${musicId}`;
        const audioElement = document.getElementById(audioId);
        const playButton = document.querySelector(`.play-music-btn[data-music-id="${musicId}"]`);
        
        if (!audioElement || !playButton) {
            console.error(`❌ [VideoGeneration] 未找到音乐元素: ${musicId}`);
            return;
        }
        
        // 如果点击的是当前正在播放的音乐，则暂停它
        if (currentPlayingMusicId === musicId && !audioElement.paused) {
            console.log(`⏸️ [VideoGeneration] 暂停当前音乐: ${musicId}`);
            audioElement.pause();
            currentPlayingMusicId = null;
            updatePlayButtonState(playButton, false);
            return;
        }
        
        // 如果点击的是其他音乐，先暂停当前播放的音乐
        if (currentPlayingMusicId && currentPlayingMusicId !== musicId) {
            const previousAudioId = `audio-${currentPlayingMusicId}`;
            const previousAudio = document.getElementById(previousAudioId);
            const previousButton = document.querySelector(`.play-music-btn[data-music-id="${currentPlayingMusicId}"]`);
            
            if (previousAudio) {
                console.log(`⏸️ [VideoGeneration] 暂停之前的音乐: ${currentPlayingMusicId}`);
                previousAudio.pause();
                if (previousButton) {
                    updatePlayButtonState(previousButton, false);
                }
            }
        }
        
        // 播放新音乐
        console.log(`▶️ [VideoGeneration] 播放音乐: ${musicId}`);
        audioElement.play().then(() => {
            currentPlayingMusicId = musicId;
            updatePlayButtonState(playButton, true);
            console.log(`✅ [VideoGeneration] 音乐播放成功: ${musicId}`);
        }).catch(error => {
            console.error(`❌ [VideoGeneration] 音乐播放失败: ${musicId}`, error);
            showAlert('danger', '音乐播放失败，请检查音频文件');
            currentPlayingMusicId = null;
            updatePlayButtonState(playButton, false);
        });
        
        // 监听音乐播放结束事件，自动重置状态
        audioElement.onended = () => {
            console.log(`🔚 [VideoGeneration] 音乐播放结束: ${musicId}`);
            currentPlayingMusicId = null;
            updatePlayButtonState(playButton, false);
        };
        
    } catch (error) {
        console.error(`❌ [VideoGeneration] 切换音乐播放状态异常:`, error);
        showAlert('danger', '播放音乐时发生错误');
    }
}

/**
 * 更新播放按钮的视觉状态
 * @param {HTMLElement} button - 播放按钮元素
 * @param {boolean} isPlaying - 是否正在播放
 */
function updatePlayButtonState(button, isPlaying) {
    if (!button) return;
    
    if (isPlaying) {
        // 正在播放：添加 playing 类，图标会切换到暂停
        button.classList.add('playing');
        // 确保图标正确显示（Bootstrap Icons）
        const icon = button.querySelector('i');
        if (icon) {
            icon.classList.remove('bi-play-fill');
            icon.classList.add('bi-pause-fill');
        }
    } else {
        // 已暂停：移除 playing 类，图标切换回播放
        button.classList.remove('playing');
        const icon = button.querySelector('i');
        if (icon) {
            icon.classList.remove('bi-pause-fill');
            icon.classList.add('bi-play-fill');
        }
    }
}

/**
 * 初始化常用音乐的播放按钮事件监听器
 */
function initCommonMusicPlayers() {
    try {
        console.log('🎵 [VideoGeneration] 初始化常用音乐播放功能...');
        
        // 为所有播放按钮绑定点击事件
        const playButtons = document.querySelectorAll('.play-music-btn');
        playButtons.forEach(button => {
            const musicId = button.getAttribute('data-music-id');
            if (musicId) {
                // 移除旧的事件监听器（如果存在）
                const newButton = button.cloneNode(true);
                button.parentNode.replaceChild(newButton, button);
                
                // 绑定新的点击事件
                newButton.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleCommonMusic(musicId);
                });
                
                console.log(`✅ [VideoGeneration] 已绑定播放按钮事件: ${musicId}`);
            }
        });
        
        console.log(`✅ [VideoGeneration] 常用音乐播放功能初始化完成，共 ${playButtons.length} 个按钮`);
    } catch (error) {
        console.error('❌ [VideoGeneration] 初始化常用音乐播放功能失败:', error);
    }
}

/**
 * 使用常用音乐（下载并上传到服务器）
 * @param {string} musicUrl - 音乐文件的URL路径（如 '/assets/music/viking01.MP3'）
 * @param {string} musicName - 音乐文件名（如 'viking01.MP3'）
 * @param {string} musicId - 音乐ID（如 'viking01'）
 */
async function useCommonMusic(musicUrl, musicName, musicId) {
    const useButton = document.querySelector(`.use-music-btn[data-music-id="${musicId}"]`);
    
    if (!useButton) {
        console.error(`❌ [VideoGeneration] 未找到使用按钮: ${musicId}`);
        return;
    }
    
    // 检查是否正在加载中，防止重复点击
    if (useButton.disabled || useButton.classList.contains('loading')) {
        console.warn('⚠️ [VideoGeneration] 正在处理中，请稍候...');
        return;
    }
    
    try {
        // 设置Loading状态
        setUseButtonLoading(useButton, true);
        
        console.log(`🎵 [VideoGeneration] 开始使用常用音乐: ${musicName} (${musicUrl})`);
        
        // 步骤1：从URL下载音乐文件
        console.log(`📥 [VideoGeneration] 正在下载音乐文件: ${musicUrl}`);
        const response = await fetch(musicUrl);
        
        if (!response.ok) {
            throw new Error(`下载失败: HTTP ${response.status} ${response.statusText}`);
        }
        
        // 步骤2：将响应转换为Blob
        const blob = await response.blob();
        console.log(`✅ [VideoGeneration] 音乐文件下载成功: ${blob.size} 字节 (${(blob.size / 1024 / 1024).toFixed(2)} MB)`);
        
        // 步骤3：将Blob转换为File对象（模拟文件上传）
        const file = new File([blob], musicName, {
            type: blob.type || 'audio/mpeg',
            lastModified: Date.now()
        });
        console.log(`📦 [VideoGeneration] 已创建File对象: ${file.name} (${file.type})`);
        
        // 步骤4：创建FormData并上传到服务器
        const formData = new FormData();
        formData.append('music', file);
        
        console.log(`📤 [VideoGeneration] 开始上传音乐到服务器...`);
        const uploadResponse = await fetch('/api/video-generation/api/upload-music', {
            method: 'POST',
            headers: sessionHeaders(),
            body: formData
        });
        
        // 检查响应是否为JSON
        const contentType = uploadResponse.headers.get('content-type');
        let result;
        
        if (contentType && contentType.includes('application/json')) {
            result = await uploadResponse.json();
        } else {
            const text = await uploadResponse.text();
            console.error('❌ [VideoGeneration] 音乐上传响应不是 JSON:', text);
            throw new Error(`服务器返回了无效响应 (HTTP ${uploadResponse.status})`);
        }
        
        console.log(`📥 [VideoGeneration] 音乐上传响应:`, result);
        
        if (uploadResponse.ok && result.success) {
            console.log(`✅ [VideoGeneration] 常用音乐上传成功: ${result.filename}`);
            // 更新UI显示
            document.getElementById('music-filename').textContent = result.filename;
            document.getElementById('music-info').style.display = 'block';
            showAlert('success', `背景音乐已设置为: ${result.filename}`);
        } else {
            const errorMsg = result.error || result.message || '音乐上传失败';
            console.error(`❌ [VideoGeneration] 常用音乐上传失败: ${errorMsg}`);
            showAlert('danger', `音乐上传失败: ${errorMsg}`);
        }
        
    } catch (error) {
        console.error(`❌ [VideoGeneration] 使用常用音乐异常:`, error);
        showAlert('danger', `使用音乐失败: ${error.message || '未知错误'}`);
    } finally {
        // 无论成功还是失败，都要取消Loading状态
        setUseButtonLoading(useButton, false);
    }
}

/**
 * 设置"使用此音乐"按钮的Loading状态
 * @param {HTMLElement} button - 按钮元素
 * @param {boolean} isLoading - 是否正在加载
 */
function setUseButtonLoading(button, isLoading) {
    if (!button) return;
    
    if (isLoading) {
        // 显示Loading状态
        button.classList.add('loading');
        button.disabled = true;
        const btnText = button.querySelector('.btn-text');
        if (btnText) {
            btnText.textContent = '使用中...';
        }
        console.log(`🔄 [VideoGeneration] 按钮进入Loading状态`);
    } else {
        // 取消Loading状态
        button.classList.remove('loading');
        button.disabled = false;
        const btnText = button.querySelector('.btn-text');
        if (btnText) {
            btnText.textContent = '使用此音乐';
        }
        console.log(`✅ [VideoGeneration] 按钮取消Loading状态`);
    }
}

/**
 * 初始化常用音乐的"使用此音乐"按钮事件监听器
 */
function initCommonMusicUseButtons() {
    try {
        console.log('🎵 [VideoGeneration] 初始化常用音乐"使用"功能...');
        
        // 为所有"使用此音乐"按钮绑定点击事件
        const useButtons = document.querySelectorAll('.use-music-btn');
        useButtons.forEach(button => {
            const musicUrl = button.getAttribute('data-music-url');
            const musicName = button.getAttribute('data-music-name');
            const musicId = button.getAttribute('data-music-id');
            
            if (musicUrl && musicName && musicId) {
                // 移除旧的事件监听器（如果存在）
                const newButton = button.cloneNode(true);
                button.parentNode.replaceChild(newButton, button);
                
                // 绑定新的点击事件
                newButton.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    useCommonMusic(musicUrl, musicName, musicId);
                });
                
                console.log(`✅ [VideoGeneration] 已绑定"使用"按钮事件: ${musicId} (${musicName})`);
            } else {
                console.warn(`⚠️ [VideoGeneration] 按钮缺少必要的data属性:`, { musicUrl, musicName, musicId });
            }
        });
        
        console.log(`✅ [VideoGeneration] 常用音乐"使用"功能初始化完成，共 ${useButtons.length} 个按钮`);
    } catch (error) {
        console.error('❌ [VideoGeneration] 初始化常用音乐"使用"功能失败:', error);
    }
}

// 上传背景图片
async function uploadBackground(event) {
    const file = event?.target?.files?.[0] || backgroundFileInput.value?.files?.[0];
    if (!file) return;
    
    const formData = new FormData();
    formData.append('background', file);
  
    try {
        console.log('🎨 [VideoGeneration] 开始上传背景图片:', file.name, file.size, 'bytes');

        const response = await fetch('/api/video-generation/api/upload-background', {
            method: 'POST',
            headers: sessionHeaders(),
            body: formData
        });
        
        const result = await response.json();
        if (result.success) {
            console.log('✅ [VideoGeneration] 背景图片上传成功:', result);
            document.getElementById('background-filename').textContent = result.filename;
            document.getElementById('background-info').style.display = 'block';
            showAlert('success', `背景图片上传成功: ${result.filename}`);
        } else {
            console.warn('⚠️ [VideoGeneration] 背景图片上传失败:', result);
            showAlert('danger', '背景图片上传失败: ' + result.message);
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 背景图片上传异常:', error);
        showAlert('danger', '背景图片上传失败');
    }
}

// 移除背景图片
function removeBackground() {
    document.getElementById('background-file').value = '';
    document.getElementById('background-info').style.display = 'none';
}

// 上传背景视频
async function uploadBackgroundVideo(event) {
    const file = event?.target?.files?.[0] || backgroundVideoFileInput.value?.files?.[0];
    if (!file) return;
    
    const formData = new FormData();
    formData.append('background_video', file);
    
    try {
        console.log('🎬 [VideoGeneration] 开始上传背景视频:', file.name, file.size, 'bytes');

        const response = await fetch('/api/video-generation/api/upload-background-video', {
            method: 'POST',
            headers: sessionHeaders(),
            body: formData
        });
        
        const result = await response.json();
        if (result.success) {
            console.log('✅ [VideoGeneration] 背景视频上传成功:', result);
            document.getElementById('background-video-filename').textContent = result.filename;
            document.getElementById('background-video-info').style.display = 'block';
            showAlert('success', `背景视频上传成功: ${result.filename}`);
        } else {
            console.warn('⚠️ [VideoGeneration] 背景视频上传失败:', result);
            showAlert('danger', '背景视频上传失败: ' + result.message);
        }
    } catch (error) {
        console.error('❌ [VideoGeneration] 背景视频上传异常:', error);
        showAlert('danger', '背景视频上传失败');
    }
}

// 移除背景视频
function removeBackgroundVideo() {
    document.getElementById('background-video-file').value = '';
    document.getElementById('background-video-info').style.display = 'none';
}

// 构建图片展示 URL
function buildImageUrl(filename, folderType) {
    const encoded = encodeURIComponent(filename)
    const sid = encodeURIComponent(getSessionId())
    return `/api/video-generation/uploads/${folderType}/${encoded}?sid=${sid}`
}

// 显示图片 - 更新响应式数组
function displayImages(folderType, images) {
    const target = folderType === 'variable' ? variableImages : fixedImages
    const orderTarget = folderType === 'variable' ? variableOrder : fixedOrder
    const dirty = folderType === 'variable' ? variableDirty.value : fixedDirty.value
    
    target.value = images.map(filename => ({
        filename,
        url: buildImageUrl(filename, folderType)
    }))
    
    // dirty 时不覆盖拖拽排序结果，仅更新已有项的 URL
    if (!dirty) {
        orderTarget.value = [...target.value]
    } else {
        // 保留现有顺序，合并新增/删除的图片
        const currentFilenames = new Set(orderTarget.value.map(i => i.filename))
        const newFilenames = new Set(target.value.map(i => i.filename))
        const urlMap = {}
        target.value.forEach(i => { urlMap[i.filename] = i.url })
        
        // 移除已删除的图片
        orderTarget.value = orderTarget.value.filter(i => newFilenames.has(i.filename))
        // 追加新增的图片到末尾
        target.value.forEach(i => {
            if (!currentFilenames.has(i.filename)) {
                orderTarget.value.push(i)
            }
        })
        // 更新所有项的 URL（可能 session 变了）
        orderTarget.value.forEach(i => {
            if (urlMap[i.filename]) i.url = urlMap[i.filename]
        })
    }
}

// 追加新图片到现有列表
function addImages(folderType, newImages) {
    const target = folderType === 'variable' ? variableImages : fixedImages
    const orderTarget = folderType === 'variable' ? variableOrder : fixedOrder
    const existing = new Set(target.value.map(i => i.filename))
    const toAdd = newImages.filter(f => !existing.has(f)).map(filename => ({
        filename,
        url: buildImageUrl(filename, folderType)
    }))
    if (toAdd.length > 0) {
        target.value = [...target.value, ...toAdd]
        orderTarget.value = [...target.value]
    }
}

// 拖拽开始：保存拖拽前快照
function onDragStart(slot) {
    const order = slot === 'variable' ? variableOrder : fixedOrder
    preDragSnapshot.value[slot] = order.value.map(i => i.filename)
}

// 拖拽变化：标记 dirty
function onDragChange(slot) {
    if (slot === 'variable') {
        variableDirty.value = true
    } else {
        fixedDirty.value = true
    }
    // 实时同步 textarea：取消防抖，直接按当前拖拽顺序更新输入框
    if (slot === 'variable' && variableLinkInputTimer) {
        clearTimeout(variableLinkInputTimer)
        variableLinkInputTimer = null
    } else if (slot === 'fixed' && fixedLinkInputTimer) {
        clearTimeout(fixedLinkInputTimer)
        fixedLinkInputTimer = null
    }
    const order = slot === 'variable' ? variableOrder : fixedOrder
    const textareaId = slot === 'variable' ? 'variable-link-input' : 'fixed-link-input'
    const textarea = document.getElementById(textareaId)
    if (!textarea || order.value.length === 0) return
    const urlMap = filenameToUrl[slot]
    const links = []
    for (const item of order.value) {
        const url = urlMap[item.filename]
        if (url) links.push(url)
    }
    if (links.length > 0) {
        textarea.value = links.join('\n')
    }
}

// 全局保存顺序
function buildSavePayload(slot) {
    const order = slot === 'variable' ? variableOrder : fixedOrder
    return {
        client_version: lastKnownVersion.value,
        slot,
        order: order.value.map(i => i.filename)
    }
}

function rollbackOrder(slot) {
    const snapshot = preDragSnapshot.value[slot]
    if (!snapshot || snapshot.length === 0) return
    const order = slot === 'variable' ? variableOrder : fixedOrder
    const images = slot === 'variable' ? variableImages : fixedImages
    const urlMap = {}
    images.value.forEach(i => { urlMap[i.filename] = i.url })
    order.value = snapshot.map(fn => ({ filename: fn, url: urlMap[fn] || buildImageUrl(fn, slot) }))
}

async function saveOrder() {
    if (!hasUnsavedChanges.value || isSaving.value) return

    // 暂停自动同步
    const wasPaused = window.__syncPaused
    window.__syncPaused = true

    isSaving.value = true
    const slots = []
    if (variableDirty.value) slots.push('variable')
    if (fixedDirty.value) slots.push('fixed')

    let hasConflict = false
    try {
        for (const slot of slots) {
            const payload = buildSavePayload(slot)
            const resp = await fetch('/api/video-generation/api/reorder-images', {
                method: 'POST',
                headers: sessionHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify(payload)
            })
            const data = await resp.json()

            if (resp.ok && data.success) {
                lastKnownVersion.value = data.version
                if (slot === 'variable') variableDirty.value = false
                else fixedDirty.value = false
                showAlert('success', '顺序已保存')
                // 刷新列表
                await loadImages()
                // 同步 textarea 的顺序
                syncTextareaFromOrder(slot)
            } else if (resp.status === 409) {
                hasConflict = true
                rollbackOrder(slot)
                showAlert('warning', '内容已被其他操作更新，请刷新后重试')
                break
            } else {
                rollbackOrder(slot)
                const errMsg = data.error || data.message || '未知错误'
                console.error('重排失败:', slot, payload, data)
                showAlert('danger', `重排失败: ${errMsg}`)
                break
            }
        }
    } catch (e) {
        console.error('❌ 保存顺序失败:', e)
        showAlert('danger', '重排失败，已恢复原顺序')
    } finally {
        isSaving.value = false
        // 恢复自动同步
        if (!wasPaused) {
            window.__syncPaused = false
        }
    }
}

// 删除图片（卡片×按钮）
async function deleteImage(filename, folderType) {
    try {
        const response = await fetch('/api/video-generation/api/delete-image', {
            method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({filename, folder_type: folderType})
        });

        if (response.ok) {
            // 从本地 order 中移除
            const order = folderType === 'variable' ? variableOrder : fixedOrder
            order.value = order.value.filter(i => i.filename !== filename)

            // 从 filenameToUrl 中查找对应链接并同步移除 textarea
            const urlMap = filenameToUrl[folderType]
            const strippedFilename = stripAllPrefixes(filename)
            let removedUrl = null
            for (const [k, v] of Object.entries(urlMap)) {
                if (stripAllPrefixes(k) === strippedFilename) {
                    removedUrl = v
                    delete urlMap[k]
                    break
                }
            }
            if (removedUrl) {
                removeLinkFromTextarea(folderType, removedUrl)
            }

            // 标记为未保存（因为顺序变了），并标记脏状态让用户稍后保存
            if (folderType === 'variable') variableDirty.value = true
            else fixedDirty.value = true

            await loadImages()
            showAlert('success', '图片已删除')
        } else {
            const data = await response.json()
            showAlert('danger', data.error || '删除失败')
        }
    } catch (error) {
        showAlert('danger', '删除失败: ' + error.message)
    }
}

// 从 textarea 中移除指定链接
function removeLinkFromTextarea(slot, urlToRemove) {
    const textareaId = slot === 'variable' ? 'variable-link-input' : 'fixed-link-input'
    const textarea = document.getElementById(textareaId)
    if (!textarea) return
    const lines = textarea.value.split('\n').map(l => l.trim()).filter(Boolean)
    textarea.value = lines.filter(l => l !== urlToRemove).join('\n')
}

// 剥离所有前导 00x_ 前缀（防多层叠加）
function stripAllPrefixes(filename) {
    let s = filename
    while (/^\d{3}_/.test(s)) s = s.replace(/^\d{3}_/, '')
    return s
}

// 重排后刷新 filenameToUrl 的键名
function rebuildFilenameToUrl(slot) {
    const order = slot === 'variable' ? variableOrder : fixedOrder
    const urlMap = filenameToUrl[slot]
    // 构建 stripped → url 映射
    const oldStrippedMap = {}
    for (const [k, url] of Object.entries(urlMap)) {
        oldStrippedMap[stripAllPrefixes(k)] = url
    }
    if (Object.keys(oldStrippedMap).length === 0) return
    // 用当前顺序中的新文件名重建
    const newMap = {}
    for (const item of order.value) {
        const stripped = stripAllPrefixes(item.filename)
        if (oldStrippedMap[stripped]) {
            newMap[item.filename] = oldStrippedMap[stripped]
        }
    }
    filenameToUrl[slot] = newMap
}

// 根据当前顺序同步 textarea
function syncTextareaFromOrder(slot) {
    // 取消待执行的防抖定时器，防止回环触发
    if (slot === 'variable' && variableLinkInputTimer) {
        clearTimeout(variableLinkInputTimer)
        variableLinkInputTimer = null
    } else if (slot === 'fixed' && fixedLinkInputTimer) {
        clearTimeout(fixedLinkInputTimer)
        fixedLinkInputTimer = null
    }

    const order = slot === 'variable' ? variableOrder : fixedOrder
    const textareaId = slot === 'variable' ? 'variable-link-input' : 'fixed-link-input'
    const textarea = document.getElementById(textareaId)
    if (!textarea || order.value.length === 0) return

    rebuildFilenameToUrl(slot)

    const urlMap = filenameToUrl[slot]
    const links = []
    for (const item of order.value) {
        const url = urlMap[item.filename]
        if (url) {
            links.push(url)
        }
    }
    if (links.length > 0) {
        textarea.value = links.join('\n')
    }
}

// 强制全部重新下载（跳过 diff，清空后重新下载所有链接）
async function forceFullDownload(slot, signal, taskId) {
    const textareaId = slot === 'variable' ? 'variable-link-input' : 'fixed-link-input'
    const textarea = document.getElementById(textareaId)
    if (!textarea) { showAlert('warning', '未找到链接输入框'); return }
    const linkText = textarea.value.trim()
    if (!linkText) { showAlert('warning', '请先填写图片链接'); return }

    const links = linkText.split(/[\s\n,，、]+/).map(l => l.trim()).map(l => l.startsWith('@') ? l.substring(1).trim() : l).filter(Boolean)
    const imageLinks = links.filter(l => detectImageLinkType(l) === 'image')
    if (imageLinks.length === 0) { showAlert('warning', '未找到有效的图片链接'); return }

    // 暂停自动同步，防止防抖定时器干扰
    const wasPaused = window.__syncPaused
    window.__syncPaused = true

    // 进度条元素
    const prefix = slot === 'variable' ? 'variable' : 'fixed'
    const progressContainer = document.getElementById(`${prefix}-link-download-progress`)
    const progressBar = document.getElementById(`${prefix}-link-download-progress-bar`)
    const progressText = document.getElementById(`${prefix}-link-download-text`)
    const progressPercent = document.getElementById(`${prefix}-link-download-percent`)

    try {
        // 已被新任务取代则静默退出
        if (taskId && taskId !== downloadTasks[slot].activeTaskId) return
        // 显示进度条
        if (progressContainer) progressContainer.style.display = 'block'
        if (progressBar) progressBar.style.width = '0%'
        if (progressPercent) progressPercent.textContent = '0%'
        if (progressText) progressText.textContent = '正在清空旧文件...'

        // 检查是否已被取消
        if (signal?.aborted) return

        // 清空文件夹
        await fetch('/api/video-generation/api/clear-images', {
            method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({ folder_type: slot })
        })
        if (signal?.aborted) return
        await new Promise(r => setTimeout(r, 400))
        if (signal?.aborted) return
        filenameToUrl[slot] = {}
        if (slot === 'variable') variableOrder.value = []
        else fixedOrder.value = []

        // 逐个下载
        let successCount = 0, failCount = 0
        for (let i = 0; i < imageLinks.length; i++) {
            if (signal?.aborted) break
            const pct = Math.round(((i + 1) / imageLinks.length) * 100)
            if (progressText) progressText.textContent = `正在下载第 ${i + 1} / ${imageLinks.length} 个图片...`
            if (progressBar) progressBar.style.width = pct + '%'
            if (progressPercent) progressPercent.textContent = pct + '%'

            const downloadFn = slot === 'variable' ? downloadImageToVariable : downloadImageToFixed
            const result = await downloadFn(imageLinks[i], i + 1)
            if (result && result.success) successCount++
            else failCount++
            await new Promise(r => setTimeout(r, 300))
        }
        if (signal?.aborted) return
        await loadImages()
        // 重置脏标记
        if (slot === 'variable') {
            variableDirty.value = false
            preDragSnapshot.value.variable = variableOrder.value.map(i => i.filename)
        } else {
            fixedDirty.value = false
            preDragSnapshot.value.fixed = fixedOrder.value.map(i => i.filename)
        }
        if (successCount > 0) showAlert('success', `成功下载 ${successCount} 张图片`)
        if (failCount > 0) showAlert('warning', `${failCount} 张下载失败`)
    } finally {
        window.__syncPaused = wasPaused
        if (taskId && taskId !== downloadTasks[slot].activeTaskId) return
        if (signal?.aborted) {
            if (progressContainer) progressContainer.style.display = 'none'
        } else {
            setTimeout(() => {
                if (progressContainer) progressContainer.style.display = 'none'
            }, 1500)
        }
    }
}

// 生成视频
async function generateVideos() {
    if (isGenerating.value) {
        ElMessage.warning('正在生成视频中，请勿重复点击！');
        return;
    }
    
    // 未保存改动确认
    if (hasUnsavedChanges.value) {
        ElMessage.warning('您有未保存的顺序改动，请先保存顺序');
        return
    }
    
    const duration = videoDuration.value;
    if (isNaN(duration) || duration <= 0) {
        ElMessage.warning('请输入有效的时长');
        return;
    }
    
    isGenerating.value = true;
    generateProgress.value = 0;
    
    try {
        const musicFilename = document.getElementById('music-filename')?.textContent || null;
        const backgroundFilename = document.getElementById('background-filename')?.textContent || null;
        const blurBackground = document.getElementById('blur-background')?.checked || false;
        const backgroundVideoFilename = document.getElementById('background-video-filename')?.textContent || null;
        
        console.log('🎬 [VideoGeneration] 准备生成视频（异步模式），参数:', {
            duration: duration,
            music_file: musicFilename,
            background_file: backgroundFilename,
            blur_background: blurBackground,
            background_video_file: backgroundVideoFilename,
            rotation_mode: rotationMode.value
        });
        
        // 第一步：提交生成任务（立即返回 taskId，不再长时间等待）
        const submitResponse = await fetch('/api/video-generation/api/generate', {
            method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({
                duration: duration,
                music_file: musicFilename,
                background_file: backgroundFilename,
                blur_background: blurBackground,
                background_video_file: backgroundVideoFilename,
                rotation_mode: rotationMode.value
            })
        });
        
        const submitData = await parseJsonResponse(submitResponse, '提交视频生成任务');
        
        if (!submitData || !submitData.success || !submitData.task_id) {
            throw new Error(submitData?.message || '提交生成任务失败');
        }
        
        const taskId = submitData.task_id;
        console.log('📋 [VideoGeneration] 异步任务已提交, taskId:', taskId);
        
        // 第二步：轮询任务状态，直到完成或失败
        const POLL_INTERVAL = 2000;  // 每 2 秒查询一次
        const MAX_POLL_TIME = 3600000; // 最多轮询 60 分钟
        const startTime = Date.now();
        let pollCount = 0;
        
        while (true) {
            // 检查是否超时
            if (Date.now() - startTime > MAX_POLL_TIME) {
                throw new Error('视频生成超时（超过60分钟），请减少图片数量后重试');
            }
            
            // 等待间隔
            await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL));
            pollCount++;
            
            // 查询任务状态
            const statusResponse = await fetch(
                `/api/video-generation/api/generate/status?task_id=${encodeURIComponent(taskId)}`,
                { headers: sessionHeaders({}) }
            );
            const statusData = await parseJsonResponse(statusResponse, '查询生成状态');
            
            if (!statusData) {
                console.warn(`[VideoGeneration] 第 ${pollCount} 次轮询返回空数据，继续等待...`);
                continue;
            }
            
            console.log(`🔍 [VideoGeneration] 轮询 #${pollCount}: status=${statusData.status}, progress=${statusData.progress}%`);
            
            // 更新进度条（使用服务端真实进度）
            if (typeof statusData.progress === 'number') {
                generateProgress.value = Math.max(generateProgress.value, statusData.progress);
            }
            
            if (statusData.status === 'completed') {
                // 生成成功！
                const result = statusData.result;
                if (!result || !result.videos || !Array.isArray(result.videos) || result.videos.length === 0) {
                    const errorMsg = result?.message || '视频生成完成，但没有生成任何视频。请检查图片和设置。';
                    showAlert('warning', errorMsg);
                    console.error('视频生成失败 - 没有视频:', result);
                    return;
                }
                
                const successMessage = result.message || `成功生成 ${result.videos.length} 个视频`;
                showAlert('success', successMessage);
                if (result.failed_count && result.failed_count > 0) {
                    showAlert('warning', `有 ${result.failed_count} 个视频生成失败，请检查日志。`);
                }
                loadVideos();
                showResultModal(result.videos);
                
                // 清空背景素材的显示
                removeBackground();
                removeMusic();
                removeBackgroundVideo();
                console.log('🧹 [VideoGeneration] 已清空背景素材的显示');
                
                // 同步视频链接到广告页面
                if (result.videos && result.videos.length > 0) {
                    try {
                        const videoLinks = buildOrderedVideoLinks(result.videos);
                        
                        const { useAdCampaignStore } = await import('@/stores/adCampaign.js');
                        const adStore = useAdCampaignStore();
                        adStore.updateFormData({ '商品图片链接': videoLinks });
                        adStore.workflowMode = 'carousel';
                        adStore.setMaterialTypeByMode('carousel');
                        adStore.syncSource = 'video';
                        
                        showAlert('success', `已同步 ${result.videos.length} 个视频链接到广告页面`);
                        console.log('✅ [VideoGeneration] 视频链接已同步到广告页面');
                    } catch (error) {
                        console.warn('⚠️ [VideoGeneration] 同步视频链接失败:', error);
                    }
                }
                return; // 成功完成，退出轮询
                
            } else if (statusData.status === 'failed') {
                // 生成失败
                const errorMessage = statusData.error || '视频生成失败，请检查日志';
                showAlert('danger', errorMessage);
                console.error('视频生成失败:', statusData);
                return;
                
            } else if (statusData.status === 'not_found') {
                throw new Error('生成任务丢失，请重新提交');
            }
            // status === 'pending' 或 'running'：继续轮询
        }
        
    } catch (error) {
        let errorMessage = '生成失败: ' + error.message;
        if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
            errorMessage = '网络连接失败，请检查网络连接或确保视频服务正在运行';
        }
        showAlert('danger', errorMessage);
        console.error('视频生成异常:', error);
    } finally {
        isGenerating.value = false;
        generateProgress.value = 100;
        setTimeout(() => {
            generateProgress.value = 0;
            isGenerating.value = false
        }, 1500);
    }
}

// 显示结果模态框
function showResultModal(videos) {
    // 保存当前生成的视频列表，用于一键下载功能
    currentGeneratedVideos = videos || [];
    console.log(`💾 [VideoGeneration] 已保存 ${currentGeneratedVideos.length} 个视频到下载列表`, currentGeneratedVideos);
    
    const content = document.getElementById('result-content');
    content.innerHTML = `
        <div class="row">
            ${videos.map((video, index) => `
                <div class="col-md-6 mb-3">
                    <div class="card">
                        <div class="card-body">
                            <h6 class="card-title">${video.video_name}</h6>
                            <p class="card-text">
                                <small class="text-muted">
                                    时长: ${video.duration.toFixed(1)}秒<br>
                                    图片数: ${video.sequence.length}张
                                </small>
                            </p>
                            <button class="btn btn-primary btn-sm" onclick="downloadGeneratedVideo(${index})">
                                <i class="bi bi-download"></i> 下载
                            </button>
            </div>
                    </div>
                </div>
            `).join('')}
        </div>
        <div class="text-center mt-4">
            <button type="button" class="btn btn-success" onclick="downloadAllVideos()">
                <i class="bi bi-download"></i> 一键下载所有视频
                </button>
            </div>
    `;
    
    // 使用 Bootstrap Modal
    const modalElement = document.getElementById('resultModal');
    if (window.bootstrap && window.bootstrap.Modal) {
        new window.bootstrap.Modal(modalElement).show();
        } else {
        // 降级方案：直接显示模态框
        modalElement.style.display = 'block';
        modalElement.classList.add('show');
    }
}

// 按当前结果数组索引下载，避免把 OSS URL 拼进 inline handler。
function downloadGeneratedVideo(index) {
    const video = currentGeneratedVideos[index]
    if (!video) {
        showAlert('danger', '视频结果不存在')
        return
    }
    downloadVideo(video.video_name, video.oss_url)
}

// 下载视频到本地（源文件来自 OSS）
async function downloadVideo(filename, ossUrl = '') {
    try {
        if (!ossUrl) {
            throw new Error('视频缺少 OSS 链接')
        }
        const downloadUrl = ossUrl;

        console.log('📥 开始下载视频:', filename);

        const link = document.createElement('a')
        link.href = downloadUrl
        link.download = filename
        link.style.display = 'none'
        document.body.appendChild(link)
        link.click()
        setTimeout(() => document.body.removeChild(link), 1000)

        console.log('✅ 视频下载已触发:', filename);
        showAlert('success', `视频 ${filename} 开始下载`);
    } catch (error) {
        console.error('❌ 视频下载失败:', error);
        showAlert('danger', `视频下载失败: ${error.message}`);
    }
}

// 一键下载所有视频到本地（逐个下载，就像手动点击每个下载按钮）
async function downloadAllVideos() {
    try {
        console.log('📥 开始一键下载所有视频...');
        
        // 优先使用当前生成的视频列表（与显示的视频一致）
        let videos = [];
        if (currentGeneratedVideos && currentGeneratedVideos.length > 0) {
            // 使用保存的当前生成视频列表
            videos = currentGeneratedVideos.map(video => ({
                filename: video.video_name,  // 转换为API需要的格式
                video_name: video.video_name,
                oss_url: video.oss_url,
                duration: video.duration,
                sequence: video.sequence
            }));
            console.log(`✅ [VideoGeneration] 使用当前生成的视频列表: ${videos.length} 个视频`);
        } else {
            // 降级方案：如果列表为空，才调用API获取所有视频
            console.log('⚠️ [VideoGeneration] 当前视频列表为空，降级使用API获取所有视频');
            const response = await fetch('/api/video-generation/api/videos', {
                headers: sessionHeaders()
            });
            
            if (!response.ok) {
                throw new Error(`获取视频列表失败: HTTP ${response.status}`);
            }
            
            const data = await response.json();
            videos = data.videos || [];
        }
        
        if (videos.length === 0) {
            showAlert('warning', '没有可下载的视频');
            return;
        }
        
        console.log(`📋 找到 ${videos.length} 个视频，开始逐个下载...`);
        showAlert('info', `正在下载 ${videos.length} 个视频，请稍候...`);
        
        let successCount = 0;
        let failedCount = 0;
        const failedVideos = [];
        
        // 逐个下载每个视频，每个下载之间延迟一小段时间，避免浏览器阻止多个下载
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            const filename = video.filename || video.video_name;
            
            try {
                console.log(`📥 正在下载视频 ${i + 1}/${videos.length}: ${filename}`);
                
                // 调用单个视频下载函数（复用现有的downloadVideo逻辑）
                const downloadUrl = video.oss_url;
                if (!downloadUrl) {
                    throw new Error('视频缺少 OSS 链接');
                }

                const link = document.createElement('a')
                link.href = downloadUrl
                link.download = filename
                link.style.display = 'none'
                document.body.appendChild(link)
                link.click()
                setTimeout(() => document.body.removeChild(link), 1000)

                successCount++;
                console.log(`✅ 视频下载成功 ${i + 1}/${videos.length}: ${filename}`);
                
                // 每个视频下载后延迟 1 秒，降低浏览器阻止连续下载的概率
                if (i < videos.length - 1) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
                
            } catch (error) {
                failedCount++;
                failedVideos.push(filename);
                console.error(`❌ 视频下载失败 ${i + 1}/${videos.length}: ${filename} - ${error.message}`);
            }
        }
        
        // 显示最终结果
        if (failedCount === 0) {
            console.log(`✅ 所有 ${successCount} 个视频下载完成`);
            showAlert('success', `成功下载 ${successCount} 个视频`);
        } else {
            console.warn(`⚠️ 下载完成: 成功 ${successCount} 个, 失败 ${failedCount} 个`);
            showAlert('warning', `下载完成: 成功 ${successCount} 个, 失败 ${failedCount} 个${failedVideos.length > 0 ? ` (${failedVideos.join(', ')})` : ''}`);
        }
        
    } catch (error) {
        console.error('❌ 一键下载失败:', error);
        const errorMessage = error.message || '未知错误';
        showAlert('danger', `一键下载失败: ${errorMessage}`);
    }
}

// 加载视频列表
async function loadVideos() {
    try {
        const response = await fetch('/api/video-generation/api/videos', {
            headers: sessionHeaders()
        });
        const data = await response.json();
        displayVideos(data.videos || []);
    } catch (error) {
        console.error('加载视频失败:', error);
    }
}

// 显示视频列表
function displayVideos(videos) {
    const container = document.getElementById('videos-list');
    currentListedVideos = videos || [];
    
    if (currentListedVideos.length === 0) {
        container.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="bi bi-video fs-1"></i>
                <p>暂无生成的视频</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = currentListedVideos.map((video, index) => {
        return `
            <div class="video-item">
                <div class="d-flex align-items-center">
                    <i class="bi bi-play-circle fs-4 me-3 text-primary"></i>
            <div class="flex-grow-1">
                        <h6 class="mb-1">${video.filename}</h6>
                        <small class="text-muted">
                            大小: ${formatFileSize(video.size)} | 
                            创建时间: ${new Date(video.created).toLocaleString()}
                        </small>
            </div>
                    <div>
                        <button class="btn btn-primary btn-sm" onclick="downloadListedVideo(${index})">
                            <i class="bi bi-download"></i> 下载
                        </button>
            </div>
                </div>
            </div>
        `;
    }).join('');
}

function downloadListedVideo(index) {
    const video = currentListedVideos[index]
    if (!video) {
        showAlert('danger', '视频结果不存在')
        return
    }
    downloadVideo(video.filename || video.video_name, video.oss_url)
}

// 清空后端文件
async function clearAllFiles() {
    try {
        const response = await fetch('/api/video-generation/api/clear-all', {
                method: 'POST',
            headers: sessionHeaders({'Content-Type': 'application/json'})
        });
        if (response.ok) {
            console.log('✅ 已清空后端旧文件');
            } else {
            console.log('⚠️ 清空后端文件失败');
        }
    } catch (error) {
        console.log('⚠️ 清空后端文件失败:', error);
    }
}

// 清空所有前端显示数据
function clearAllData() {
    variableImages.value = []
    variableOrder.value = []
    variableDirty.value = false
    fixedImages.value = []
    fixedOrder.value = []
    fixedDirty.value = false
    generatedVideos.value = []
    
    const musicInfo = document.getElementById('music-info');
    const musicFile = document.getElementById('music-file');
    if (musicInfo) musicInfo.style.display = 'none';
    if (musicFile) musicFile.value = '';
    
    const backgroundInfo = document.getElementById('background-info');
    const backgroundFile = document.getElementById('background-file');
    const blurBackground = document.getElementById('blur-background');
    if (backgroundInfo) backgroundInfo.style.display = 'none';
    if (backgroundFile) backgroundFile.value = '';
    if (blurBackground) blurBackground.checked = false;
    
    const backgroundVideoInfo = document.getElementById('background-video-info');
    const backgroundVideoFile = document.getElementById('background-video-file');
    if (backgroundVideoInfo) backgroundVideoInfo.style.display = 'none';
    if (backgroundVideoFile) backgroundVideoFile.value = '';
}

async function clearAll() {
    try {
        await ElMessageBox.confirm('确定要清空所有文件吗？此操作不可恢复！', '确认清空', { type: 'warning' })
        
        console.log('🗑️  [VideoGeneration] 用户点击清空所有按钮')
        
        // 1. 清空视频服务的文件
        const response = await fetch('/api/video-generation/api/clear-all', {
            method: 'POST',
            headers: sessionHeaders()
        });
        
        if (response.ok) {
            // 清空图片和视频显示
            loadImages();
            loadVideos();
            clearAllData();
            
            // 2. 清空图片链接文件 - 这是真正的关键！
            console.log('🗑️  [VideoGeneration] 清空图片链接文件...')
            const sessionIdForClear = encodeURIComponent(getSessionId())
            const clearLinksResponse = await fetch(`/api/image-links?sid=${sessionIdForClear}`, {
                method: 'DELETE',
                headers: sessionHeaders({ 'Content-Type': 'application/json' })
            })
            
            if (clearLinksResponse.ok) {
                console.log('✅ [VideoGeneration] 图片链接文件已清空')
            } else {
                console.warn('⚠️  [VideoGeneration] 清空图片链接失败，但不影响继续')
            }
            
            // 3. 重置同步状态
            console.log('🔄 [VideoGeneration] 重置同步状态')
            __lastDownloadedSignature = ''
            window.lastSyncedLinks = null
            
            // 4. 隐藏同步的图片链接区域
            const syncedSection = document.getElementById('synced-images-section')
            if (syncedSection) {
                syncedSection.style.display = 'none'
                console.log('✅ [VideoGeneration] 已隐藏同步图片链接区域')
            }
            
            // 5. 同步清空广告页面的视频链接 + 重置模式
            try {
                const { useAdCampaignStore } = await import('@/stores/adCampaign.js');
                const adStore = useAdCampaignStore();
                adStore.updateFormData({ '商品图片链接': '' });
                adStore.workflowMode = 'standard';
                adStore.syncSource = 'none';
                console.log('✅ [VideoGeneration] 已清空广告页面的视频链接');
            } catch (error) {
                console.warn('⚠️ [VideoGeneration] 清空广告页面视频链接失败:', error);
            }
            
            showAlert('success', '所有文件已清空');
        } else {
            const data = await response.json();
            showAlert('danger', data.error || '清空失败');
        }
    } catch (error) {
        showAlert('danger', '清空失败: ' + error.message);
    }
}

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// 显示提示信息
function showAlert(type, message) {
    const fn = { success: ElMessage.success, warning: ElMessage.warning, danger: ElMessage.error, info: ElMessage.info }[type] || ElMessage.info
    fn(message)
}

// 在所有函数定义后，暴露全局函数到 window
window.uploadFiles = uploadFiles
window.uploadMusic = uploadMusic
window.uploadBackground = uploadBackground
window.uploadBackgroundVideo = uploadBackgroundVideo
window.generateVideos = generateVideos
window.clearAll = clearAll
window.deleteImage = deleteImage
window.removeBackground = removeBackground
window.removeBackgroundVideo = removeBackgroundVideo
window.removeMusic = removeMusic
window.downloadVideo = downloadVideo
window.downloadGeneratedVideo = downloadGeneratedVideo
window.downloadListedVideo = downloadListedVideo
window.downloadAllVideos = downloadAllVideos
window.showAlert = showAlert
window.removeSyncedImage = function() {}
window.manualDownloadVariableLinks = manualDownloadVariableLinks
window.manualDownloadFixedLinks = manualDownloadFixedLinks
window.toggleCommonMusic = toggleCommonMusic
window.useCommonMusic = useCommonMusic
console.log('✅ [VideoGeneration] 全局函数已暴露到 window 对象')
</script>


<style scoped>
/* ============================================================
   视频生成页面 - 实用主义风格
   ============================================================ */
.vg-page { display:flex; flex-direction:column; height:100%; background:#fafbfc; }
.vg-page * { box-sizing:border-box; }

/* 顶部工具栏 */
.vg-toolbar {
  display:flex; align-items:center; justify-content:space-between;
  padding:12px 20px; background:#fff; border-bottom:1px solid #e5e7eb;
  position:sticky; top:0; z-index:10; flex-shrink:0;
}
.vg-toolbar-left { display:flex; align-items:center; gap:10px; }
.vg-toolbar-right { display:flex; align-items:center; gap:8px; }
.vg-label { font-size:14px; color:#6b7280; font-weight:500; }
.vg-hint { font-size:13px; color:#9ca3af; margin-left:4px; }
.vg-guide-trigger {
  border:0; background:transparent; color:#4b5563; padding:2px 4px;
  font-size:13px; cursor:pointer; text-decoration:underline; text-underline-offset:3px;
}
.vg-guide-trigger:hover, .vg-guide-trigger:focus { color:#111827; outline:none; }
.vg-guide { color:#4b5563; font-size:13px; line-height:1.6; }
.vg-guide-title { color:#111827; font-size:14px; font-weight:600; margin-bottom:8px; }
.vg-guide p { margin:5px 0; }
.vg-guide-example { margin-top:9px !important; padding-top:8px; border-top:1px solid #e5e7eb; color:#6b7280; }

.vg-primary-spu-guide {
  display:flex; gap:16px; align-items:flex-start; padding:10px 20px;
  border-bottom:1px solid #f1d5a8; background:#fffbeb; color:#78350f;
  flex-shrink:0;
}
.vg-primary-spu-title { flex:0 0 auto; font-size:14px; font-weight:700; }
.vg-primary-spu-copy { display:flex; flex-wrap:wrap; gap:4px 18px; font-size:13px; line-height:1.5; }
.vg-primary-spu-copy span { display:inline-block; }

/* 主内容 */
.vg-main { flex:1; overflow-y:auto; padding:16px 20px 32px; }

/* 三列 */
.vg-columns { display:flex; gap:16px; align-items:flex-start; }
.vg-columns > .vg-card { flex:1; min-width:0; }
.vg-columns > .vg-resources { flex:0 0 300px; }

/* 卡片 */
.vg-card { background:#fff; border:1px solid #e5e7eb; border-radius:6px; }
.vg-card-header {
  display:flex; align-items:center; gap:8px;
  padding:12px 16px; border-bottom:1px solid #f3f4f6;
}
.vg-card-title { font-size:15px; font-weight:600; color:#1f2937; }
.vg-card-sub { font-size:13px; color:#9ca3af; }
.vg-count {
  margin-left:auto; font-size:13px; color:#6b7280;
  background:#f3f4f6; padding:1px 7px; border-radius:10px;
}
.vg-card-body { padding:14px 16px; }

/* 输入区 */
.vg-field { margin-bottom:12px; }
.vg-textarea {
  width:100%; border:1px solid #d1d5db; border-radius:4px;
  padding:8px 10px; font-size:14px; color:#374151; resize:vertical;
  font-family:inherit; outline:none; transition:border-color .15s;
}
.vg-textarea:focus { border-color:#6b7280; }
.vg-textarea::placeholder { color:#9ca3af; }
.vg-field-actions { display:flex; gap:8px; margin-top:6px; }
.vg-link-btn {
  font-size:13px; color:#6b7280; background:none; border:none;
  cursor:pointer; padding:2px 0; text-decoration:underline; text-underline-offset:2px;
}
.vg-link-btn:hover { color:#374151; }
.vg-link-btn:disabled { color:#d1d5db; cursor:not-allowed; text-decoration:none; }

/* 进度条 */
.vg-link-progress { padding:8px 0; }
.vg-progress-text { font-size:13px; color:#6b7280; margin-bottom:4px; }
.vg-progress-bar-bg {
  height:4px; background:#f3f4f6; border-radius:2px; overflow:hidden;
}
.vg-progress-bar-fill {
  height:100%; background:#374151; border-radius:2px;
  transition:width .3s ease; font-size:0; color:#fff; text-align:center;
}

/* 同步区 */
.vg-synced { margin-bottom:12px; padding:10px; background:#f9fafb; border-radius:4px; border:1px solid #e5e7eb; }
.vg-synced-list { font-size:13px; color:#6b7280; }

/* 上传区 */
.vg-upload {
  border:1px dashed #d1d5db; border-radius:4px; padding:20px;
  text-align:center; cursor:pointer; transition:all .15s;
  display:flex; flex-direction:column; gap:4px;
  margin-bottom:12px;
}
.vg-upload:hover { border-color:#9ca3af; background:#fafafa; }
.vg-upload.dragover { border-color:#374151; background:#f3f4f6; }
.vg-upload span { font-size:14px; color:#6b7280; }
.vg-upload-hint { font-size:13px !important; color:#9ca3af !important; }
.vg-upload-sm { padding:12px; }

/* 图片列表 */
.vg-images { margin-top:4px; }
.vg-images-hint { font-size:13px; color:#9ca3af; margin-bottom:8px; padding:6px 8px; background:#f9fafb; border-radius:4px; }
.vg-images-empty { text-align:center; padding:24px 0; font-size:14px; color:#9ca3af; }
.vg-image-item {
  display:flex; align-items:center; gap:10px; padding:8px;
  border:1px solid #e5e7eb; border-radius:4px; margin-bottom:6px;
  background:#fff; cursor:grab; transition:border-color .15s;
}
.vg-image-item:hover { border-color:#9ca3af; }
.vg-image-idx {
  width:20px; height:20px; border-radius:50%; background:#374151;
  color:#fff; font-size:13px; font-weight:600; display:flex;
  align-items:center; justify-content:center; flex-shrink:0;
}
.vg-image-thumb { width:48px; height:48px; object-fit:cover; border-radius:3px; flex-shrink:0; }
.vg-image-name { flex:1; font-size:13px; color:#6b7280; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.vg-primary-marker {
  flex-shrink:0; padding:2px 7px; border-radius:3px; background:#fef3c7;
  color:#92400e; font-size:12px; font-weight:600; white-space:nowrap;
}
.vg-image-del {
  font-size:18px; color:#9ca3af; cursor:pointer; flex-shrink:0;
  width:22px; height:22px; display:flex; align-items:center; justify-content:center;
  border-radius:3px; transition:all .1s;
}
.vg-image-del:hover { color:#dc2626; background:#fee2e2; }

/* 资源面板 */
.vg-resources .vg-card-body { display:flex; flex-direction:column; gap:16px; }
.vg-res-group {  }
.vg-res-label { font-size:14px; font-weight:500; color:#374151; margin-bottom:8px; }
.vg-res-info { font-size:13px; color:#6b7280; margin-top:8px; display:flex; align-items:center; gap:8px; }
.vg-res-remove { color:#ef4444; cursor:pointer; font-size:13px; text-decoration:none; }
.vg-res-remove:hover { text-decoration:underline; }
.vg-res-check { margin-top:6px; }
.vg-res-check label { font-size:13px; color:#6b7280; cursor:pointer; display:flex; align-items:center; gap:4px; }
.vg-res-check input { margin:0; }

/* 音乐列表 */
.vg-music-list {
  max-height:240px; overflow-y:auto; border:1px solid #e5e7eb;
  border-radius:4px; margin-bottom:8px;
}
.vg-music-item {
  display:flex; align-items:center; gap:8px; padding:6px 10px;
  border-bottom:1px solid #f3f4f6; font-size:14px;
}
.vg-music-item:last-child { border-bottom:none; }
.vg-music-name { flex:1; color:#374151; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.vg-music-play {
  width:26px; height:26px; border:1px solid #d1d5db; border-radius:13px;
  background:#fff; cursor:pointer; display:flex; align-items:center;
  justify-content:center; transition:all .1s; padding:0;
}
.vg-music-play:hover { border-color:#9ca3af; }
.vg-music-play.playing { background:#374151; border-color:#374151; color:#fff; }
.vg-music-play-icon { font-size:12px; }
.vg-music-use {
  font-size:13px; color:#374151; background:none; border:1px solid #d1d5db;
  border-radius:3px; padding:2px 8px; cursor:pointer; transition:all .1s;
}
.vg-music-use:hover { background:#f3f4f6; border-color:#9ca3af; }
.vg-music-use.loading { opacity:.6; pointer-events:none; }

/* 生成进度 */
.vg-gen-progress {
  display:flex; align-items:center; gap:12px;
  padding:12px 16px; margin-top:16px; background:#fff;
  border:1px solid #e5e7eb; border-radius:6px;
}
.vg-gen-label { font-size:14px; color:#6b7280; white-space:nowrap; }
.vg-gen-pct { font-size:14px; color:#374151; font-weight:500; white-space:nowrap; }

/* 视频列表 */
.vg-videos { margin-top:16px; }
.vg-videos-empty { text-align:center; padding:32px 0; font-size:14px; color:#9ca3af; background:#fff; border:1px solid #e5e7eb; border-radius:6px; }

/* 拖拽 */
.sortable-ghost { opacity:.4; background:#f3f4f6 !important; }
.sortable-item { transition:transform .2s ease; user-select:none; }
.sortable-delete { opacity:.7; transition:opacity .15s ease; font-size:18px; font-weight:bold; cursor:pointer; }
.sortable-delete:hover { opacity:1; color:#dc2626; }

/* Element Plus 按钮微调 */
.vg-toolbar .el-button--small { font-size:14px; padding:5px 12px; }
.vg-toolbar .el-input-number--small { width:90px; }
.vg-toolbar .el-switch--small { --el-switch-on-color:#374151; }

@media (max-width: 900px) {
  .vg-toolbar { align-items:flex-start; gap:10px; flex-wrap:wrap; padding:10px 12px; }
  .vg-toolbar-left, .vg-toolbar-right { flex-wrap:wrap; }
  .vg-primary-spu-guide { flex-direction:column; gap:4px; padding:10px 12px; }
  .vg-main { padding:12px; }
  .vg-columns { flex-direction:column; }
  .vg-columns > .vg-card, .vg-columns > .vg-resources { width:100%; flex:1 1 auto; }
}
</style>
