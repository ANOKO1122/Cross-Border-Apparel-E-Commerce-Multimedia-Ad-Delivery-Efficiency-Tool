import { defineStore } from 'pinia'
import { ref, reactive, computed, watch } from 'vue'
import { normalizeUrl } from '@/utils/urlNormalize'
import { parseFixedProductSpus } from '@/utils/fixedProduct'
import { ElMessage, ElMessageBox } from 'element-plus'
import { EXCLUDE_COUNTRY_CODES } from '@/constants/countries'

const FB_DEFAULT_AD_COPY = "Stop scrolling, this outfit is made for you. My closet’s new favorite must-have piece. Other outfits: boring! This one: main character mode. Can’t pick a favorite—who can help me choose? Which color do you hope I restock next? What occasion will you wear this outfit to? Tell me your favorite shade!"

export const useAdCampaignStore = defineStore('adCampaign', () => {
  // 表单数据状态
  const formData = reactive({
    '商品ID': '',
    '商品SPU': '',
    '商品图片链接': '',
    '专辑链接': '',
    '固定部分商品ID': '',
    '广告域名': '',
    '账户编号': '',
    '产品批次名': '',
    '发布人': '',
    '素材形式': '单图',
    '广告架构-系列模式': 'all',
    '广告架构-每系列广告组数': 1,
    '广告架构-每广告组广告数': 1,
    '广告架构-预算层级': 'adSet',
    '像素': '',
    '预算': '',
    '投放国家': [],
    '排除国家': [],
    '投放区域': [],
    '投放地区': '',
    '受众设置': [],
    '优化目标': '',
    '进阶赋能型受众': '关闭',
    '控制选项-年龄下限': '',
    '建议受众-性别': '2',
    '建议受众-最小年龄': '',
    '建议受众-最大年龄': '',
    '最小年龄': '',
    '最大年龄': '',
    '广告语': '',
    '标题': '',
    '描述': '',
    '受益人': ''
  })

  // 页面状态
  const isAdvancedAudience = ref(false)
  const generating = ref(false)

  // ========== 工作流模式状态 ==========
  /**
   * 工作流模式
   * - 'standard': 标准模式（保留原有功能，自由填写，1:1生成表格）
   * - 'stitch_sync': 拼图对齐模式（支持固定 N:1 和按外链规格自动混拼）
   */
  const workflowMode = ref('standard')

  // ========== 拼图对齐比例 ==========
  /**
   * 拼图对齐比例
   * - 'auto' / '1:1' / '3:1' / '4:1' / '5:1' / '6:1'，默认 'auto'
   * - 仅在 stitch_sync 模式下生效
   */
  const stitchRatio = ref('auto')

  /**
   * 获取拼图对齐的 N 值
   * 从 stitchRatio 解析，例如 '4:1' → 4
   */
  const getStitchN = () => {
    return parseInt(stitchRatio.value, 10) || 3
  }

  const isAutoStitch = computed(() => stitchRatio.value === 'auto')

  // ========== 视频广告投放 - 轮播子模式 ==========
  /**
   * 视频广告投放页内的轮播开关
   * true: 轮播模式（3:1，对应视频生成页开了轮播开关）
   * false: 非轮播模式（1:1，对应视频生成页没开轮播）
   */
  const carouselRotationEnabled = ref(false)

  // ========== 同步来源标记 ==========
  /**
   * 同步来源标记
   * - 'none': 无数据来源
   * - 'host': 数据来自 FB HOST_INITIALIZE
   * - 'excel': 数据来自Excel导入
   * - 'stitch': 数据来自拼图页面同步
   * - 'video': 数据来自视频生成页面同步
   */
  const syncSource = ref('none')

  // FB iframe 中固定 SPU 匹配的 UI 状态；最终 ID 仍写入兼容字段“固定部分商品ID”。
  const fixedProductSpus = ref('')
  const fixedProductMatch = reactive({ status: 'idle', items: [], missingSpus: [], shopId: '', error: '' })
  const hostBusinessSessionId = ref('')
  const fbDefaultsSessionId = ref('')
  const fbDefaultsApplied = computed(() => {
    return !!hostBusinessSessionId.value && fbDefaultsSessionId.value === hostBusinessSessionId.value
  })

  // ========== 数据映射关系（持久化） ==========
  /**
   * 产品数据映射关系
   * 用于管理外链、图片链接、商品ID/SPU之间的对应关系
   */
  const productDataMapping = ref({
    // 外链记录数组
    // 每个元素包含：外链URL、对应的图片链接数组、商品信息数组
    externalLinks: [],
    
    // 图片链接到商品的映射（key: 归一化后的URL）
    // 用于快速查找图片对应的商品信息
    imageToProduct: {},
    
    // 商品ID和商品SPU数组（原始数据备份）
    productIds: [],
    productSpus: []
  })

  const resolveStitchRatio = (candidate, fallbackLinks = []) => {
    const parsed = parseInt(String(candidate ?? fallbackLinks.length ?? ''), 10)
    return [1, 3, 4, 5, 6].includes(parsed) ? `${parsed}:1` : null
  }

  const ensureStitchSyncContext = async () => {
    const modeChanged = workflowMode.value !== 'stitch_sync'
    if (modeChanged) {
      workflowMode.value = 'stitch_sync'
      stitchRatio.value = 'auto'
      ElMessage.info('已切换到拼图对齐模式（自动混拼）')
    }

    return true
  }

  // 方法：重置表单数据
  const resetFormData = () => {
    Object.keys(formData).forEach(key => {
      if (Array.isArray(formData[key])) {
        formData[key] = []
      } else if (typeof formData[key] === 'number') {
        formData[key] = ''
      } else {
        formData[key] = ''
      }
    })
    
    // 重置默认值
    formData['进阶赋能型受众'] = '关闭'
    formData['建议受众-性别'] = '2'
    formData['素材形式'] = '单图'
    formData['广告架构-系列模式'] = 'all'
    formData['广告架构-每系列广告组数'] = 1
    formData['广告架构-每广告组广告数'] = 1
    formData['广告架构-预算层级'] = 'adSet'
    isAdvancedAudience.value = false
  }

  // 方法：更新表单数据
  const updateFormData = (newData) => {
    Object.assign(formData, newData)
  }

  const clearHostBusinessContext = (sessionId = '') => {
    ;[
      '商品ID',
      '商品SPU',
      '商品图片链接',
      '专辑链接',
      '固定部分商品ID',
      '广告域名',
      '产品批次名',
      '发布人'
    ].forEach(key => { formData[key] = '' })
    formData['账户编号'] = ''
    formData['像素'] = ''
    formData['投放国家'] = []
    formData['排除国家'] = []
    formData['投放区域'] = []
    formData['最小年龄'] = ''
    formData['最大年龄'] = ''
    formData['建议受众-最小年龄'] = ''
    formData['建议受众-最大年龄'] = ''
    formData['建议受众-性别'] = '2'
    formData['广告语'] = ''
    formData['标题'] = ''
    formData['描述'] = ''
    formData['受益人'] = ''
    toggleAdvancedAudience('关闭')
    productDataMapping.value.externalLinks = []
    productDataMapping.value.imageToProduct = {}
    productDataMapping.value.productIds = []
    productDataMapping.value.productSpus = []
    syncSource.value = 'none'
    workflowMode.value = 'standard'
    stitchRatio.value = 'auto'
    carouselRotationEnabled.value = false
    setMaterialTypeByMode('standard')
    fixedProductSpus.value = ''
    resetFixedProductMatch()
    hostBusinessSessionId.value = String(sessionId || '')
    fbDefaultsSessionId.value = ''
  }

  // 方法：获取表单数据
  const getFormData = () => {
    return { ...formData }
  }

  // 方法：设置生成状态
  const setGenerating = (status) => {
    generating.value = status
  }

  // 方法：切换进阶受众模式
  const toggleAdvancedAudience = (mode) => {
    formData['进阶赋能型受众'] = mode
    isAdvancedAudience.value = mode === '开启'
  }

  // ========== 工作流模式切换 ==========
  /**
   * 处理工作流模式切换
   * @param {string} mode - 模式名称：'standard' | 'stitch_sync' | 'carousel'
   * @returns {Promise<boolean>} 返回是否成功切换模式
   * 
   * 技术原理：
   * 1. 相同模式直接返回，不重复弹窗或清理数据
   * 2. 仅检测拼图生成后的 externalLinks 派生数据
   * 3. 用户确认后清理拼图派生数据，保留 FB/Excel 商品源映射
   * 4. 用户取消则保持原模式不变，不清除任何表单文本
   */
  const handleModeChange = async (mode) => {
    if (workflowMode.value === mode) return true

    // imageToProduct/productIds/productSpus 是跨模式复用的商品源数据，不能在这里清理。
    const hasDerivedStitchData = productDataMapping.value.externalLinks?.length > 0
    
    if (hasDerivedStitchData) {
      try {
        await ElMessageBox.confirm(
          '切换模式将清空当前已生成的拼图外链记录，但会保留商品ID、SPU和原图映射，是否继续？',
          '切换模式确认',
          {
            type: 'warning',
            confirmButtonText: '继续切换',
            cancelButtonText: '取消'
          }
        )
        
        // 只清理拼图派生数据，保留 FB/Excel 提供的商品源映射。
        productDataMapping.value.externalLinks = []
        if (syncSource.value === 'stitch') syncSource.value = 'none'
        
        // 切换模式
        workflowMode.value = mode
        if (mode === 'stitch_sync') stitchRatio.value = 'auto'
        setMaterialTypeByMode(mode)
        if (mode === 'standard') {
          ElMessage.success('已切换到标准模式，已清空拼图外链记录并保留商品映射')
        } else if (mode === 'stitch_sync') {
          ElMessage.success('已切换到拼图对齐模式（自动混拼），已清空旧拼图外链记录并保留商品映射')
        } else {
          ElMessage.success('已切换到视频广告投放，已清空拼图外链记录并保留商品映射')
        }
        return true
      } catch {
        // 用户取消：不切换模式，不清除任何数据（包括表单文本）
        return false
      }
    } else {
      // 没有映射数据，直接切换模式
      workflowMode.value = mode
      if (mode === 'stitch_sync') stitchRatio.value = 'auto'
      setMaterialTypeByMode(mode)
      if (mode === 'standard') {
        ElMessage.info('已切换到标准模式，将跳过拼图对齐校验')
      } else if (mode === 'stitch_sync') {
        ElMessage.info('已切换到拼图对齐模式，将按每条外链的拼图规格自动对齐')
      } else if (carouselRotationEnabled.value) {
        ElMessage.info('已切换到视频广告投放（轮播模式），将按3:1生成表格')
      } else {
        ElMessage.info('已切换到视频广告投放（非轮播模式），将按1:1生成表格')
      }
      return true
    }
  }

  // ========== 素材形式自动填入 ==========
  /**
   * 根据工作流模式设置素材形式默认值
   * stitch_sync → 拼图
   * carousel + 轮播开启 → 轮播视频
   * 其他 → 单图
   */
  const setMaterialTypeByMode = (mode) => {
    if (mode === 'stitch_sync') {
      formData['素材形式'] = '拼图'
    } else if (mode === 'carousel' && carouselRotationEnabled.value === true) {
      formData['素材形式'] = '轮播视频'
    } else {
      formData['素材形式'] = '单图'
    }
  }

  // 轮播开关变化时更新素材形式（仅在 carousel 模式下生效）
  watch(carouselRotationEnabled, (enabled) => {
    if (workflowMode.value === 'carousel') {
      formData['素材形式'] = enabled ? '轮播视频' : '单图'
    }
  })

  // ========== Excel导入相关方法 ==========
  /**
   * 建立图片链接到商品的映射关系
   * 在Excel导入后调用，用于后续的图片匹配
   * 
   * @param {string[]} productIds - 商品ID数组
   * @param {string[]} productSpus - 商品SPU数组
   * @param {string[]} productImages - 商品图片链接数组（已归一化）
   */
  const buildImageToProductMapping = (productIds, productSpus, productImages) => {
    // 保存原始数据
    productDataMapping.value.productIds = productIds
    productDataMapping.value.productSpus = productSpus
    
    // 建立映射关系
    const mapping = {}
    productImages.forEach((imageUrl, index) => {
      const normalizedUrl = normalizeUrl(imageUrl)
      if (normalizedUrl && productIds[index] && productSpus[index]) {
        mapping[normalizedUrl] = {
          productId: productIds[index],
          productSpu: productSpus[index]
        }
      }
    })
    
    productDataMapping.value.imageToProduct = mapping
    console.log('✅ [Store] 已建立图片到商品的映射关系，共', Object.keys(mapping).length, '条')
  }

  /**
   * 扫描素材库并打标签
   * Excel导入后，扫描imageStitch store中的素材，为匹配的素材打上商品信息标签
   * 
   * @param {string[]} productIds - 商品ID数组
   * @param {string[]} productSpus - 商品SPU数组
   * @param {string[]} productImages - 商品图片链接数组（原始URL，未归一化）
   */
  const scanAndTagMaterials = (productIds, productSpus, productImages) => {
    // 动态导入imageStitchStore（避免循环依赖）
    import('./imageStitch').then(({ useImageStitchStore }) => {
      const imageStitchStore = useImageStitchStore()
      
      productImages.forEach((imageUrl, index) => {
        const normalizedUrl = normalizeUrl(imageUrl)
        const productId = productIds[index]
        const productSpu = productSpus[index]
        
        // 在素材库中查找匹配的素材
        const matchedMaterial = imageStitchStore.materials.find(material => {
          const materialUrl = normalizeUrl(material.originalUrl || material.publicUrl || '')
          return materialUrl === normalizedUrl
        })
        
        if (matchedMaterial) {
          // 给素材打上商品信息标签
          matchedMaterial.productInfo = {
            productId,
            productSpu,
            productImage: imageUrl
          }
          console.log(`✅ [Store] 素材已标记商品信息: ${matchedMaterial.id} -> ${productId}/${productSpu}`)
        }
      })
    }).catch(error => {
      console.warn('⚠️ [Store] 扫描素材库失败（可能imageStitchStore未初始化）:', error)
    })
  }

  /**
   * 应用 FB 商品上下文。首次初始化填入表单；页面重新挂载时只刷新商品源映射，
   * 避免把已经生成的拼图或视频链接覆盖回 HOST_INITIALIZE 原图。
   */
  const applyHostProductContext = (productIds, productSpus, productImages, sessionId = '') => {
    if (sessionId && String(sessionId) !== hostBusinessSessionId.value) return false
    const shouldInitializeForm = syncSource.value === 'none'
    if (shouldInitializeForm) {
      formData['商品ID'] = productIds.join('\n')
      formData['商品SPU'] = productSpus.join('\n')
      formData['商品图片链接'] = productImages.join('\n')
      syncSource.value = 'host'
    }

    buildImageToProductMapping(productIds, productSpus, productImages)
    scanAndTagMaterials(productIds, productSpus, productImages)
    return shouldInitializeForm
  }

  const applyResolvedProductContext = (items = []) => {
    const productIds = items.map(item => String(item?.productId || ''))
    const productSpus = items.map(item => String(item?.spu || ''))
    const productImages = items.map(item => String(item?.imageUrl || ''))
    formData['商品ID'] = productIds.join('\n')
    formData['商品SPU'] = productSpus.join('\n')
    formData['商品图片链接'] = productImages.join('\n')
    productDataMapping.value.externalLinks = []
    syncSource.value = 'host'
    buildImageToProductMapping(productIds, productSpus, productImages)
    scanAndTagMaterials(productIds, productSpus, productImages)
  }

  const clearResolvedProductContext = () => {
    formData['商品ID'] = ''
    formData['商品图片链接'] = ''
    productDataMapping.value.externalLinks = []
    productDataMapping.value.imageToProduct = {}
    productDataMapping.value.productIds = []
    productDataMapping.value.productSpus = []
    syncSource.value = 'host'
  }

  const applySelectedAdAccount = (account = {}) => {
    formData['账户编号'] = String(account.accountCode || account.code || '')
    formData['像素'] = String(account.pixelId || account.pixel || '').replace(/^tp:/, '')
    formData['广告域名'] = String(account.domain || '')
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
  }

  const applyFBDefaults = ({ adAccount = {}, shop = {}, sessionId = '' } = {}) => {
    const targetSessionId = String(sessionId || hostBusinessSessionId.value || '')
    if (!targetSessionId || targetSessionId !== hostBusinessSessionId.value) return false
    if (fbDefaultsApplied.value) return false
    formData['账户编号'] = String(adAccount.accountCode || adAccount.code || adAccount.id || '')
    formData['像素'] = String(adAccount.pixelId || adAccount.pixel || '').replace(/^tp:/, '')
    formData['广告域名'] = String(adAccount.domain || shop.domain || '')
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
    formData['投放国家'] = []
    formData['投放区域'] = ['eea', 'nafta']
    formData['排除国家'] = [...EXCLUDE_COUNTRY_CODES]
    formData['最小年龄'] = 18
    formData['最大年龄'] = 35
    formData['建议受众-性别'] = '2'
    formData['广告语'] = FB_DEFAULT_AD_COPY
    formData['标题'] = 'Hot sale'
    formData['受益人'] = String(shop.name || '')
    fbDefaultsSessionId.value = targetSessionId
    return true
  }

  function resetFixedProductMatch() {
    fixedProductMatch.status = 'idle'
    fixedProductMatch.items = []
    fixedProductMatch.missingSpus = []
    fixedProductMatch.shopId = ''
    fixedProductMatch.error = ''
    formData['固定部分商品ID'] = ''
  }

  const setFixedProductSpus = (value) => {
    const nextValue = String(value || '')
    const currentSpus = parseFixedProductSpus(fixedProductSpus.value)
    const nextSpus = parseFixedProductSpus(nextValue)
    const isSameSpuList = currentSpus.length === nextSpus.length &&
      currentSpus.every((spu, index) => spu === nextSpus[index])

    fixedProductSpus.value = nextValue
    if (isSameSpuList && fixedProductMatch.status !== 'loading') return
    resetFixedProductMatch()
  }

  const invalidateFixedProductMatch = () => {
    resetFixedProductMatch()
  }

  const setFixedProductIdsManual = (value) => {
    fixedProductMatch.status = value.trim() ? 'manual' : 'idle'
    fixedProductMatch.items = []
    fixedProductMatch.missingSpus = []
    fixedProductMatch.shopId = ''
    fixedProductMatch.error = ''
    formData['固定部分商品ID'] = value
  }

  const setFixedProductMatchLoading = (shopId) => {
    resetFixedProductMatch()
    fixedProductMatch.status = 'loading'
    fixedProductMatch.shopId = String(shopId || '')
  }

  const setFixedProductMatchResult = ({ shopId, items = [], missingSpus = [], requestedSpus = [] }) => {
    const itemBySpu = new Map(items
      .filter(item => item?.spu && item?.productId)
      .map(item => [String(item.spu), item]))
    const explicitMissing = new Set(missingSpus.map(String))
    requestedSpus.forEach(spu => {
      if (!itemBySpu.has(String(spu))) explicitMissing.add(String(spu))
    })
    const orderedItems = requestedSpus.length > 0
      ? requestedSpus.map(spu => itemBySpu.get(String(spu))).filter(Boolean)
      : items
    fixedProductMatch.items = orderedItems
    fixedProductMatch.missingSpus = [...explicitMissing]
    fixedProductMatch.shopId = String(shopId || '')
    fixedProductMatch.error = ''
    fixedProductMatch.status = explicitMissing.size > 0 ? 'partial' : 'success'
    formData['固定部分商品ID'] = explicitMissing.size === 0
      ? orderedItems.map(item => item.productId).filter(Boolean).join('\n')
      : ''
  }

  const setFixedProductMatchError = (error) => {
    resetFixedProductMatch()
    fixedProductMatch.status = 'error'
    fixedProductMatch.error = error?.message || String(error || '匹配失败')
  }

  const validateFixedProductMatch = () => {
    if (!fixedProductSpus.value.trim()) return true
    if (fixedProductMatch.status === 'manual' && formData['固定部分商品ID'].trim()) {
      ElMessage.warning('当前将使用手工填写的固定商品ID，不采用左侧SPU匹配关系')
      return true
    }
    if (fixedProductMatch.status === 'success' && formData['固定部分商品ID']) return true
    ElMessage.warning('请先完成固定商品SPU匹配，并确保所有SPU都已找到商品ID')
    return false
  }

  // ========== 外链同步相关方法 ==========
  /**
   * 添加外链（智能切换模式）
   * 首次从拼图同步时替换当前原图/视频链接，后续拼图继续追加
   * 
   * @param {string} externalLink - 外链URL
   * @param {Array} imageLinks - 图片链接数组，每个元素包含 { link, productInfo? }
   */
  const addExternalLink = async (externalLink, imageLinks, stitchMeta = {}) => {
    const incomingRatio = resolveStitchRatio(stitchMeta.stitchRatio || stitchMeta.pieceCount, imageLinks)
    const contextReady = await ensureStitchSyncContext()
    if (!contextReady) {
      return false
    }

    // 去重检查：检查外链是否已存在
    const normalizedExternalLink = normalizeUrl(externalLink)
    const existing = productDataMapping.value.externalLinks.find(
      item => normalizeUrl(item.externalLink) === normalizedExternalLink
    )
    
    if (existing) {
      ElMessage.warning('该外链已同步过，不再重复追加')
      return false
    }
    
    // 构建外链记录
    const linkRecord = {
      externalLink,
      imageLinks: imageLinks.map(item => normalizeUrl(item.link)),
      productInfo: imageLinks.map(item => item.productInfo).filter(Boolean), // 商品信息（如果有）
      pieceCount: parseInt(incomingRatio, 10) || imageLinks.length,
      stitchRatio: incomingRatio || stitchRatio.value,
    }
    
    // 第一条拼图外链替换 FB 原图、Excel 原图或旧视频链接；后续拼图外链才追加。
    const isFirstStitchSync = syncSource.value !== 'stitch' ||
      productDataMapping.value.externalLinks.length === 0
    
    if (isFirstStitchSync) {
      productDataMapping.value.externalLinks = [linkRecord]
      formData['商品图片链接'] = externalLink
      ElMessage.info('首次同步拼图外链，已替换当前商品图片或视频链接')
    } else {
      // 追加模式：后续同步或首次同步但之前没有Excel数据
      productDataMapping.value.externalLinks.push(linkRecord)
      const existingLinks = formData['商品图片链接'] ? 
        formData['商品图片链接'].split('\n').filter(l => l.trim()) : []
      existingLinks.push(externalLink)
      formData['商品图片链接'] = existingLinks.join('\n')
    }
    
    // 更新同步来源标记
    syncSource.value = 'stitch'
    
    // 更新映射关系（如果图片链接有对应的商品信息）
    updateImageLinkMapping()
    
    console.log('✅ [Store] 已添加外链:', externalLink)
    return true
  }

  /**
   * 更新图片链接映射关系
   * 当外链同步时，如果图片链接有对应的商品信息，更新映射
   */
  const updateImageLinkMapping = () => {
    productDataMapping.value.externalLinks.forEach(linkRecord => {
      linkRecord.imageLinks.forEach((imageLink, index) => {
        const normalizedLink = normalizeUrl(imageLink)
        const productInfo = linkRecord.productInfo?.[index]
        
        if (productInfo && !productDataMapping.value.imageToProduct[normalizedLink]) {
          productDataMapping.value.imageToProduct[normalizedLink] = {
            productId: productInfo.productId,
            productSpu: productInfo.productSpu
          }
        }
      })
    })
  }

  // ========== 数据对齐相关方法 ==========
  /**
   * 对齐数据
   * 根据外链和图片链接，匹配商品ID和SPU，按 N:1 规则对齐（N 由 stitchRatio 决定）
   */
  const alignData = () => {
    if (workflowMode.value !== 'stitch_sync') {
      ElMessage.warning('请先切换到拼图对齐模式')
      return
    }
    
    // 校验
    if (!validateStrictStitch()) {
      return
    }
    
    // 对齐逻辑
    const externalLinks = productDataMapping.value.externalLinks || []
    const alignedProductIds = []
    const alignedProductSpus = []
    
    externalLinks.forEach((linkRecord) => {
      const { imageLinks, productInfo } = linkRecord
      const recordRatio = resolveStitchRatio(
        linkRecord.stitchRatio || linkRecord.pieceCount,
        productInfo || imageLinks
      )
      const N = isAutoStitch.value ? parseInt(recordRatio, 10) : getStitchN()
      
      // 优先使用素材自带的商品信息（最准确）
      if (productInfo && productInfo.length === N) {
        productInfo.forEach(info => {
          alignedProductIds.push(info.productId)
          alignedProductSpus.push(info.productSpu)
        })
      } else {
        // 降级：通过图片链接查找映射表
        imageLinks.forEach(imageLink => {
          const normalizedLink = normalizeUrl(imageLink)
          const product = productDataMapping.value.imageToProduct[normalizedLink]
          if (product) {
            alignedProductIds.push(product.productId)
            alignedProductSpus.push(product.productSpu)
          }
        })
      }
    })
    
    // 更新表单
    formData['商品ID'] = alignedProductIds.join('\n')
    formData['商品SPU'] = alignedProductSpus.join('\n')
    
    ElMessage.success('数据对齐完成')
    console.log('✅ [Store] 数据对齐完成，共对齐', externalLinks.length, '组数据')
  }

  // ========== 校验函数 ==========
  /**
   * 解析层函数：从表单文本框中实时解析有效的外链列表
   * 
   * 技术原理：
   * 1. 按换行符分割文本
   * 2. 去除每行的首尾空格
   * 3. 过滤掉空行（确保统计准确）
   * 
   * 设计理念：
   * - 以表单为准：直接读取用户当前在文本框中看到的数据
   * - 实时解析：每次调用都重新解析，反映最新的用户操作
   * - 健壮性：处理空行和空格，确保统计准确
   * 
   * @returns {string[]} 有效的外链数组
   */
  const getFormLinks = () => {
    const linksText = formData['商品图片链接'] || ''
    
    // 按换行符分割，去除空格，过滤空行
    return linksText
      .split('\n')
      .map(link => link.trim())
      .filter(link => link !== '') // 过滤空行，这才是用户真正想要的外链
  }

  /**
   * 按表单外链顺序解析每组拼图。自动混拼使用各外链自己的 pieceCount，
   * 固定比例模式继续使用全局 N，以保持原有行为。
   */
  const getStitchLinkGroups = (links = getFormLinks()) => {
    const linkRecordMap = new Map()
    ;(productDataMapping.value.externalLinks || []).forEach(linkRecord => {
      linkRecordMap.set(normalizeUrl(linkRecord.externalLink), linkRecord)
    })

    return links.map(link => {
      const linkRecord = linkRecordMap.get(normalizeUrl(link)) || null
      const recordRatio = linkRecord
        ? resolveStitchRatio(
            linkRecord.stitchRatio || linkRecord.pieceCount,
            linkRecord.productInfo || linkRecord.imageLinks || []
          )
        : null
      const recordPieceCount = recordRatio ? parseInt(recordRatio, 10) : 0
      const expectedCount = isAutoStitch.value ? recordPieceCount : getStitchN()
      const productInfo = Array.isArray(linkRecord?.productInfo) ? linkRecord.productInfo : []

      return {
        link,
        linkRecord,
        productInfo,
        expectedCount,
        valid: !!linkRecord && expectedCount > 0 && productInfo.length === expectedCount
      }
    })
  }

  /**
   * 严格的 N:1 倍数校验（仅拼图对齐模式）
   * 
   * 核心设计理念：基于"实时解析"的校验 + 精准报错
   * - 校验脱离 Store 计数：完全基于 formData['商品图片链接'] 文本框内解析出的实时行数
   * - Store 职责定位：Store 仅作为"映射字典"使用，不参与计数
   * - 健壮性：在解析文本框时，务必处理好空行和空格，确保统计的链接数量是准确的
   * - 精准报错：检测具体哪一组外链缺失商品ID，并提示精确的行号范围
   * - 固定模式的 N 由 stitchRatio 决定；自动混拼按各外链 pieceCount 计算
   * 
   * 行号从 1 开始，固定模式按 N 递增，自动混拼按前序各组 pieceCount 累加。
   * 
   * @returns {boolean} 校验是否通过
   */
  const validateStrictStitch = () => {
    // 只在拼图对齐模式下校验
    if (workflowMode.value !== 'stitch_sync') {
      return true
    }
    
    // ========== 步骤1：实时解析表单中的外链数量（主数据源） ==========
    const currentLinks = getFormLinks()
    const linkCount = currentLinks.length
    
    // ========== 步骤2：解析表单中的商品ID数量 ==========
    const productIds = formData['商品ID'] ? 
      formData['商品ID'].split('\n').map(id => id.trim()).filter(id => id !== '') : []
    const idCount = productIds.length
    
    // ========== 步骤3：校验核心逻辑 ==========
    // 检查是否有外链
    if (linkCount === 0) {
      ElMessage.warning('请先同步外链或在"商品图片链接"中输入外链')
      return false
    }
    
    const stitchGroups = getStitchLinkGroups(currentLinks)
    if (isAutoStitch.value) {
      const invalidGroupIndex = stitchGroups.findIndex(group => !group.valid)
      if (invalidGroupIndex !== -1) {
        ElMessageBox.alert(
          `第 ${invalidGroupIndex + 1} 条外链未找到完整的拼图规格和商品映射，自动混拼无法确定其商品数量。请从图片拼接页重新同步该外链。`,
          '自动混拼校验失败',
          { type: 'error', confirmButtonText: '知道了' }
        )
        return false
      }
    }

    // 固定模式按全局 N 计算，自动混拼按每条外链的 pieceCount 求和
    const N = getStitchN()
    const requiredIdCount = isAutoStitch.value
      ? stitchGroups.reduce((sum, group) => sum + group.expectedCount, 0)
      : linkCount * N
    
    // 校验是否符合 N:1 关系
    if (idCount !== requiredIdCount) {
      // ========== 精准报错：检测具体哪一组缺失商品ID ==========
      let missingGroupIndex = null
      let rowCursor = 1
      for (let groupIndex = 1; groupIndex <= linkCount; groupIndex++) {
        const groupSize = stitchGroups[groupIndex - 1]?.expectedCount || N
        const startRow = rowCursor
        const endRow = startRow + groupSize - 1

        if (idCount < endRow) {
          missingGroupIndex = groupIndex
          break
        }
        rowCursor = endRow + 1
      }
      
      // 构建精准的错误提示
      let errorMessage = `数据不匹配！\n\n`
      const ratioLabel = isAutoStitch.value ? '按各外链拼图规格自动对齐' : `${N}:1 对齐`
      errorMessage += `当前有 ${linkCount} 个外链，需要 ${requiredIdCount} 个商品ID（${ratioLabel}）。\n`
      errorMessage += `但实际检测到 ${idCount} 个商品ID。\n\n`
      
      if (missingGroupIndex) {
        const startRow = stitchGroups
          .slice(0, missingGroupIndex - 1)
          .reduce((sum, group) => sum + (group.expectedCount || N), 1)
        const groupSize = stitchGroups[missingGroupIndex - 1]?.expectedCount || N
        const endRow = startRow + groupSize - 1
        errorMessage += `❌ 第 ${missingGroupIndex} 组外链缺失对应的商品ID，请检查第 ${startRow}-${endRow} 行。\n\n`
      }
      
      errorMessage += `提示：\n`
      errorMessage += isAutoStitch.value
        ? `1. 每条外链按自身拼图数量对应商品ID\n`
        : `1. 每个拼图需要${N}张图片对应${N}个商品ID\n`
      errorMessage += `2. 请检查Excel数据是否有遗漏\n`
      errorMessage += `3. 可以点击"数据对齐"按钮自动对齐数据`
      
      ElMessageBox.alert(
        errorMessage,
        '校验失败',
        { type: 'error', confirmButtonText: '知道了' }
      )
      return false
    }
    
    return true
  }

  /**
   * validateStrictThree 别名（向后兼容旧调用方）
   * @deprecated 请直接使用 validateStrictStitch
   */
  const validateStrictThree = () => validateStrictStitch()

  /**
   * 行数相等校验（所有模式通用）
   * 校验商品ID和商品SPU的行数是否一致
   * 
   * 优化：精准报错，提示具体哪一行缺失数据
   * - 如果商品ID行数多，提示第X行缺失商品SPU
   * - 如果商品SPU行数多，提示第X行缺失商品ID
   * - textarea的行号是从1开始的
   * 
   * @returns {boolean} 校验是否通过
   */
  const validateRowCountMatch = () => {
    // 解析商品ID和商品SPU（保留空行以保持位置对应）
    const productIdsRaw = formData['商品ID'] ? formData['商品ID'].split('\n') : []
    const productSpusRaw = formData['商品SPU'] ? formData['商品SPU'].split('\n') : []
    
    // 过滤空行的版本（用于统计）
    const productIds = productIdsRaw.map(id => id.trim()).filter(id => id !== '')
    const productSpus = productSpusRaw.map(spu => spu.trim()).filter(spu => spu !== '')
    
    // 行数相等，校验通过
    if (productIds.length === productSpus.length) {
      return true
    }
    
    // ========== 精准报错：找出具体哪一行缺失数据 ==========
    /**
     * 技术原理：
     * 1. 比较商品ID和商品SPU的行数差异
     * 2. 找出第一个不匹配的位置（考虑空行）
     * 3. 提示具体的行号和缺失的字段
     */
    
    let errorMessage = `数据不一致！\n\n`
    errorMessage += `商品ID有 ${productIds.length} 行\n`
    errorMessage += `商品SPU有 ${productSpus.length} 行\n\n`
    
    // 找出第一个不匹配的行（考虑空行）
    const maxLength = Math.max(productIdsRaw.length, productSpusRaw.length)
    let missingRow = null
    let missingField = null
    
    for (let i = 0; i < maxLength; i++) {
      const idExists = productIdsRaw[i] && productIdsRaw[i].trim() !== ''
      const spuExists = productSpusRaw[i] && productSpusRaw[i].trim() !== ''
      
      // 找到第一个不匹配的行（一个存在，另一个不存在）
      if (idExists && !spuExists) {
        missingRow = i + 1  // 行号从1开始
        missingField = '商品SPU'
        break
      } else if (!idExists && spuExists) {
        missingRow = i + 1  // 行号从1开始
        missingField = '商品ID'
        break
      }
    }
    
    // 如果找不到具体位置（可能是末尾缺失），使用行数差异提示
    if (missingRow) {
      errorMessage += `❌ 第 ${missingRow} 行缺失${missingField}，请检查并补齐。\n\n`
    } else if (productIds.length > productSpus.length) {
      // 商品ID更多，说明末尾缺失商品SPU
      errorMessage += `❌ 第 ${productSpus.length + 1} 行起缺失商品SPU，请检查并补齐。\n\n`
    } else {
      // 商品SPU更多，说明末尾缺失商品ID
      errorMessage += `❌ 第 ${productIds.length + 1} 行起缺失商品ID，请检查并补齐。\n\n`
    }
    
    errorMessage += `请确保商品ID和商品SPU的行数一致，且一一对应。`
    
    ElMessageBox.alert(
      errorMessage,
      '数据校验失败',
      { type: 'warning', confirmButtonText: '知道了' }
    )
    return false
  }

  /**
   * 检查对齐状态
   * 返回对齐状态的详细信息，用于可视化预览
   * 
   * @returns {Object|null} 对齐状态对象，如果不是拼图对齐模式则返回null
   */
  const checkAlignmentStatus = () => {
    if (workflowMode.value !== 'stitch_sync') return null
    
    const externalLinks = productDataMapping.value.externalLinks || []
    const imageToProduct = productDataMapping.value.imageToProduct || {}
    
    const groups = externalLinks.map((linkRecord) => {
      const { externalLink, imageLinks, productInfo } = linkRecord
      const recordRatio = resolveStitchRatio(
        linkRecord.stitchRatio || linkRecord.pieceCount,
        productInfo || imageLinks
      )
      const N = isAutoStitch.value ? parseInt(recordRatio, 10) : getStitchN()
      
      // 优先使用productInfo
      let products = []
      if (productInfo && productInfo.length > 0) {
        products = productInfo.map(info => ({
          matched: true,
          id: info.productId,
          spu: info.productSpu
        }))
      } else {
        products = imageLinks.map(imageLink => {
          const normalizedLink = normalizeUrl(imageLink)
          const product = imageToProduct[normalizedLink]
          return {
            imageLink,
            matched: !!product,
            id: product?.productId || null,
            spu: product?.productSpu || null
          }
        })
      }
      
      const matchedCount = products.filter(p => p.matched).length
      const complete = matchedCount === N
      
      return {
        externalLink,
        products,
        matched: matchedCount,
        complete
      }
    })
    
    const alignedCount = groups.filter(g => g.complete).length
    const incompleteCount = groups.filter(g => !g.complete && g.matched > 0).length
    const unmatchedCount = groups.reduce((sum, g) => {
      return sum + g.products.filter(p => !p.matched).length
    }, 0)
    
    return {
      totalGroups: groups.length,
      alignedCount,
      incompleteCount,
      unmatchedCount,
      allAligned: alignedCount === groups.length && groups.length > 0,
      groups
    }
  }

  return {
    // 状态
    formData,
    isAdvancedAudience,
    generating,
    workflowMode,
    stitchRatio,
    isAutoStitch,
    carouselRotationEnabled,
    syncSource,
    fixedProductSpus,
    fixedProductMatch,
    hostBusinessSessionId,
    fbDefaultsSessionId,
    fbDefaultsApplied,
    productDataMapping,
    
    // 方法
    getStitchN,
    getStitchLinkGroups,
    resetFormData,
    updateFormData,
    clearHostBusinessContext,
    getFormData,
    setGenerating,
    toggleAdvancedAudience,
    handleModeChange,
    setMaterialTypeByMode,
    buildImageToProductMapping,
    scanAndTagMaterials,
    applyHostProductContext,
    applyResolvedProductContext,
    clearResolvedProductContext,
    applyFBDefaults,
    applySelectedAdAccount,
    setFixedProductSpus,
    invalidateFixedProductMatch,
    setFixedProductIdsManual,
    setFixedProductMatchLoading,
    setFixedProductMatchResult,
    setFixedProductMatchError,
    validateFixedProductMatch,
    addExternalLink,
    alignData,
    validateStrictStitch,
    validateStrictThree,
    validateRowCountMatch,
    checkAlignmentStatus
  }
}, {
  // 持久化配置
  persist: {
    key: 'ad-campaign-data',
    storage: window.localStorage,
    paths: ['productDataMapping', 'workflowMode', 'syncSource', 'stitchRatio', 'carouselRotationEnabled']
  }
})
