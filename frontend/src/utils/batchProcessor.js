import { processMultiLineInput } from './productData'
import { formatDataForBackend } from './campaignFormatter'
import { groupByN } from './arrayUtils'

/**
 * 处理批量输入数据
 *
 * 根据工作流模式判断分组逻辑：
 * 1. 拼图对齐模式（workflowMode === 'stitch_sync'）→ 固定 N:1 或按外链规格动态分组
 * 2. 轮播模式（workflowMode === 'carousel' 且 carouselRotationEnabled === true）→ 3:1 分组
 * 3. 非轮播/标准模式（workflowMode === 'carousel' 但 carouselRotationEnabled === false, 或 'standard'）→ 1:1 逻辑
 *
 * @param {Object} formData - 表单数据对象
 * @param {Object} store - adCampaignStore 实例
 * @param {Object} options - silent 为 true 时不输出日志或浏览器提示，供实时预览使用
 * @returns {Array<Object>} 批量数据数组
 */
export const processBatchInput = (formData, store, options = {}) => {
  const log = options.silent ? () => {} : console.log
  const warn = options.silent ? () => {} : console.warn
  const notify = options.silent ? () => {} : (message) => alert(message)

  log('处理前的商品ID原始值:', JSON.stringify(formData['商品ID']))
  log('处理前的商品SPU原始值:', JSON.stringify(formData['商品SPU']))
  log('处理前的商品链接原始值（图片/视频）:', JSON.stringify(formData['商品图片链接']))
  log('工作流模式:', store.workflowMode)

  const processedProductIds = formData['商品ID'] ? processMultiLineInput(formData['商品ID'], options) : ''
  const processedProductSpus = formData['商品SPU'] ? processMultiLineInput(formData['商品SPU'], options) : ''
  const processedProductImages = formData['商品图片链接'] ? processMultiLineInput(formData['商品图片链接'], options) : ''

  const productIds = processedProductIds ? processedProductIds.split('\n').map(id => id.trim()).filter(id => id.length > 0) : []
  const productSpus = processedProductSpus ? processedProductSpus.split('\n').map(spu => spu.trim()).filter(spu => spu.length > 0) : []
  const productImages = processedProductImages ? processedProductImages.split('\n').map(img => img.trim()).filter(img => img.length > 0) : []

  if (productIds.length === 0 && productSpus.length === 0 && productImages.length === 0) {
    log('单个数据模式')
    return [formatDataForBackend(formData, options)]
  }

  const isStitchSyncMode = store.workflowMode === 'stitch_sync'
  const isCarouselMode = store.workflowMode === 'carousel'
  // 轮播模式下，只有 carouselRotationEnabled 为 true 时才启用 3:1 分组
  // 非轮播（carouselRotationEnabled === false）应当走标准 1:1 逻辑
  const isCarouselRotationMode = isCarouselMode && store.carouselRotationEnabled === true
  const shouldUseGroupedMode = isStitchSyncMode || isCarouselRotationMode

  if (shouldUseGroupedMode) {
    const isAutoStitchMode = isStitchSyncMode && store.isAutoStitch
    const groupSize = isStitchSyncMode ? store.getStitchN() : 3
    const modePrefix = isAutoStitchMode
      ? '[拼图对齐模式 自动混拼]'
      : isStitchSyncMode ? `[拼图对齐模式 ${groupSize}:1]` : '[轮播模式 3:1]'

    if (isAutoStitchMode) {
      log('🔗 [拼图对齐模式] 启用自动混拼，按每条外链的拼图数量分组')
    } else if (isStitchSyncMode) {
      log(`🔗 [拼图对齐模式] 启用 ${groupSize}:1 分组处理（每${groupSize}个商品ID/SPU对应1个外链）`)
    } else if (isCarouselRotationMode) {
      log('🔄 [轮播模式] 启用轮播视频模式，按3个一组分组处理')
    }

    if (productIds.length !== productSpus.length) {
      const warningMsg = `⚠️ 警告：商品ID数量(${productIds.length})与商品SPU数量(${productSpus.length})不一致！`
      warn(warningMsg)
      notify(warningMsg)
    }

    let idGroups
    let spuGroups
    if (isAutoStitchMode) {
      const stitchGroups = store.getStitchLinkGroups(productImages)
      let cursor = 0
      idGroups = stitchGroups.map(group => {
        const result = productIds.slice(cursor, cursor + group.expectedCount)
        cursor += group.expectedCount
        return result
      })
      cursor = 0
      spuGroups = stitchGroups.map(group => {
        const result = productSpus.slice(cursor, cursor + group.expectedCount)
        cursor += group.expectedCount
        return result
      })
    } else {
      idGroups = groupByN(productIds, groupSize)
      spuGroups = groupByN(productSpus, groupSize)
    }
    const groupCount = Math.max(idGroups.length, spuGroups.length)

    log(`${modePrefix} 商品ID分组: ${idGroups.length}组`, idGroups)
    log(`${modePrefix} 商品SPU分组: ${spuGroups.length}组`, spuGroups)
    log(`${modePrefix} 分组数量: ${groupCount}`)

    if (productImages.length !== groupCount) {
      const warningMsg = `⚠️ 警告：商品图片/视频链接数量(${productImages.length})与分组数量(${groupCount})不一致！期望${groupCount}个链接。`
      warn(warningMsg)
      notify(warningMsg)
    }

    const batchData = []
    for (let i = 0; i < groupCount; i++) {
      const batchItem = { ...formData }

      const idGroup = idGroups[i] || []
      batchItem['商品ID'] = idGroup.join(',')

      const spuGroup = spuGroups[i] || []
      batchItem['商品SPU'] = spuGroup.join(',')

      if (batchItem['商品ID'].includes('，')) {
        warn(`⚠️ ${modePrefix} 检测到中文逗号，自动替换为英文逗号`)
        batchItem['商品ID'] = batchItem['商品ID'].replace(/，/g, ',')
      }
      if (batchItem['商品SPU'].includes('，')) {
        warn(`⚠️ ${modePrefix} 检测到中文逗号，自动替换为英文逗号`)
        batchItem['商品SPU'] = batchItem['商品SPU'].replace(/，/g, ',')
      }

      batchItem['商品图片链接'] = productImages[i] || productImages[0] || ''

      log(`${modePrefix} 第${i + 1}组数据:`, {
        '商品ID': batchItem['商品ID'],
        '商品SPU': batchItem['商品SPU'],
        '商品图片链接': batchItem['商品图片链接']
      })

      batchData.push(formatDataForBackend(batchItem, options))
    }

    log(`${modePrefix} 最终批量数据:`, batchData)
    return batchData
  }

  // 非分组模式：1:1对应逻辑
  // carousel 模式下如果轮播关闭也走此分支（参考 modeGuideText: "非轮播=1:1，跟标准模式一样"）
  if (isCarouselMode) {
    log('📋 [视频广告投放-非轮播] 使用1:1对应逻辑（每个商品独立一行）')
  } else {
    log('📋 [标准模式] 使用1:1对应逻辑（每个商品独立一行）')
  }

  const maxLength = Math.max(productIds.length, productSpus.length, productImages.length)
  log('批量数据长度:', maxLength)

  const batchData = []
  for (let i = 0; i < maxLength; i++) {
    const batchItem = { ...formData }
    batchItem['商品ID'] = productIds[i] || productIds[0] || ''
    batchItem['商品SPU'] = productSpus[i] || productSpus[0] || ''
    batchItem['商品图片链接'] = productImages[i] || productImages[0] || ''

    log(`第${i + 1}个商品数据:`, batchItem)
    batchData.push(formatDataForBackend(batchItem, options))
  }

  log('最终批量数据:', batchData)
  return batchData
}
