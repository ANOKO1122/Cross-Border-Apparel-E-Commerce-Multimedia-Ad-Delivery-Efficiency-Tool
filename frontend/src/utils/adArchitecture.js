const positiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export const getDateStamp = (date = new Date()) => {
  const year = String(date.getFullYear()).slice(-2)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

export const getAdArchitectureConfig = (formData = {}) => {
  const campaignMode = formData['广告架构-系列模式'] === 'custom' ? 'custom' : 'all'
  return {
    campaignMode,
    adSetsPerCampaign: campaignMode === 'custom'
      ? positiveInteger(formData['广告架构-每系列广告组数'], 1)
      : null,
    adsPerAdSet: positiveInteger(formData['广告架构-每广告组广告数'], 1),
    budgetLevel: formData['广告架构-预算层级'] === 'campaign' ? 'campaign' : 'adSet',
  }
}

export const assignAdArchitecture = (records, config) => {
  const safeRecords = Array.isArray(records) ? records : []
  const adsPerAdSet = positiveInteger(config?.adsPerAdSet, 1)
  const totalAdSets = Math.ceil(safeRecords.length / adsPerAdSet)
  const adSetsPerCampaign = config?.campaignMode === 'custom'
    ? positiveInteger(config.adSetsPerCampaign, 1)
    : Math.max(totalAdSets, 1)

  return safeRecords.map((record, index) => {
    const adSetIndex = Math.floor(index / adsPerAdSet)
    const campaignIndex = Math.floor(adSetIndex / adSetsPerCampaign)
    return {
      ...record,
      architecture: {
        campaignIndex: campaignIndex + 1,
        adSetIndex: (adSetIndex % adSetsPerCampaign) + 1,
        adSetSequence: adSetIndex + 1,
      },
    }
  })
}

const asText = (value) => value === undefined || value === null ? '' : String(value).trim()

export const extractPrimarySpu = (spuField) => {
  const text = asText(spuField)
  if (!text) return ''
  return asText(text.split(',')[0])
}

export const getSafeHttpUrl = (value) => {
  if (!value) return ''
  try {
    const url = new URL(String(value))
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

export const nextFailedMediaUrls = (current, mediaInputChanged) => (
  mediaInputChanged ? new Set() : new Set(current || [])
)

export const classifyMediaKind = (mediaLink, workflowMode, isVideoLinkFn) => {
  const trimmed = asText(mediaLink)
  if (!trimmed) return 'empty'
  if (!getSafeHttpUrl(trimmed)) return 'invalid'
  if (workflowMode === 'carousel') return 'video'
  if (typeof isVideoLinkFn === 'function' && isVideoLinkFn(trimmed)) return 'video'
  return 'image'
}

export const buildCampaignName = (record, campaignIndex, dateStamp) => {
  const publisher = asText(record['发布人'])
  const account = asText(record['账户编号'])
  const batchName = asText(record['产品批次名'])
  if (!publisher || !account || !batchName) return '待补全发布人、账户编号和产品批次名'
  return `${publisher}-${account}-${dateStamp}-${batchName}-Test-${String(campaignIndex).padStart(2, '0')}`
}

export const buildAdSetName = (record, sequence, dateStamp) => {
  const countries = Array.isArray(record['投放国家'])
    ? record['投放国家'].join(',')
    : asText(record['投放国家'])
  const regions = Array.isArray(record['投放区域'])
    ? record['投放区域'].join(',').toLowerCase()
    : asText(record['投放区域']).toLowerCase()
  const location = countries && regions ? `${countries}${regions}` : countries || regions
  const minAge = asText(record['建议受众-最小年龄'] || record['最小年龄'])
  const maxAge = asText(record['建议受众-最大年龄'] || record['最大年龄'])

  if (location && minAge) {
    return `test-${dateStamp}-${location}-${minAge}${maxAge || ''}-${sequence}`
  }

  const spu = asText(record['商品SPU'])
  return spu ? `test-${spu}_AdSet-${sequence}` : '待补全投放位置、年龄或商品SPU'
}

export const buildAdName = (record, index, dateStamp) => {
  const publisher = asText(record['发布人'])
  const batchName = asText(record['产品批次名'])
  const materialType = asText(record['素材形式']) || '单图'
  if (!publisher || !batchName) return '待补全发布人和产品批次名'
  return `${publisher}-${dateStamp}${String(index + 1).padStart(2, '0')}-${batchName}-${materialType}`
}

export const buildArchitecturePreview = (
  records,
  formData,
  dateStamp = getDateStamp(),
  options = {}
) => {
  const config = getAdArchitectureConfig(formData)
  const parsedBudget = Number(formData['预算'])
  const budget = Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : 10
  const workflowMode = options.workflowMode
  const isVideoLinkFn = options.isVideoLink
  const adSetNames = new Map()
  return assignAdArchitecture(records, config).map((record, index) => {
    const adSetSequence = record.architecture.adSetSequence
    if (!adSetNames.has(adSetSequence)) {
      adSetNames.set(adSetSequence, buildAdSetName(record, adSetSequence, dateStamp))
    }
    const mediaLink = record['商品图片链接'] || ''
    const productSpu = record['商品SPU'] || ''
    const primarySpu = extractPrimarySpu(productSpu)
    const mediaKind = classifyMediaKind(mediaLink, workflowMode, isVideoLinkFn)
    return {
      index: index + 1,
      rowKey: `${index}|${mediaLink}|${productSpu}`,
      productSpu,
      productId: record['商品ID'] || '',
      mediaLink,
      mediaKind,
      primarySpu,
      campaignName: buildCampaignName(record, record.architecture.campaignIndex, dateStamp),
      adSetName: adSetNames.get(adSetSequence),
      adName: buildAdName(record, index, dateStamp),
      campaignBudget: config.budgetLevel === 'campaign' ? String(budget) : '',
      adSetBudget: config.budgetLevel === 'adSet' ? String(budget) : '',
      campaignIndex: record.architecture.campaignIndex,
      adSetSequence,
    }
  })
}

export const getArchitectureSummary = (previewRows) => {
  const rows = Array.isArray(previewRows) ? previewRows : []
  return {
    ads: rows.length,
    campaigns: new Set(rows.map(row => row.campaignIndex)).size,
    adSets: new Set(rows.map(row => row.adSetSequence)).size,
  }
}
