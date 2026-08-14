export const SPU_PUBLISH_MODE = 'spu-publish'

const SPU_PUBLISH_SOURCE_PAGES = new Set(['ads-14days', 'spu-top', 'favorites'])
const SPU_PUBLISH_CAPABILITIES = [
  'personal-presets',
  'table-generate',
  'media-tools',
  'shop-collections',
  'shop-products-resolve',
  'test-product-context'
]

export function normalizeHostInitialize(payload) {
  return {
    ...(payload?.context || {}),
    ...payload,
    sessionId: payload?.sessionId || payload?.integrationSessionId,
    entryType: payload?.entryType || payload?.context?.entryType,
    capabilities: payload?.capabilities || payload?.context?.capabilities
  }
}

function hasCompleteProducts(products) {
  return Array.isArray(products) &&
    products.length > 0 &&
    products.every(product => product?.spu && product?.productId && product?.imageUrl)
}

function hasCompleteAdAccount(adAccount) {
  if (!adAccount) return false
  const accountId = adAccount.accountCode || adAccount.code || adAccount.id
  const pixel = adAccount.pixelId || adAccount.pixel
  return !!(accountId && pixel && adAccount.domain)
}

export function isValidHostInitialize(payload, now = Date.now()) {
  if (!payload || payload.schemaVersion !== 1) return false
  const sessionId = payload.sessionId || payload.integrationSessionId
  if (typeof sessionId !== 'string' || !sessionId) return false
  if (typeof payload.integrationToken !== 'string' || !payload.integrationToken) return false
  if (!payload.expiresAt || Number.isNaN(new Date(payload.expiresAt).getTime())) return false
  if (new Date(payload.expiresAt).getTime() <= now) return false
  if (!['general', 'test-new'].includes(payload.entryType)) return false
  if (!Array.isArray(payload.capabilities) || payload.capabilities.some(item => typeof item !== 'string')) return false
  if (!payload.publisher?.id || !payload.publisher?.name) return false
  if (payload.adAccount && !hasCompleteAdAccount(payload.adAccount)) return false

  if (payload.entryType === 'general') {
    if (!payload.sessionMode) return true
    if (payload.sessionMode !== SPU_PUBLISH_MODE) return false
    if (!SPU_PUBLISH_SOURCE_PAGES.has(payload.sourcePage)) return false
    if (payload.batchNameMode !== 'manual' || payload.batchName !== '') return false
    if (!payload.shop?.id || !payload.shop?.domain) return false
    if (!hasCompleteAdAccount(payload.adAccount) || !hasCompleteProducts(payload.products)) return false
    if (payload.capabilities.includes('test-completion')) return false
    return SPU_PUBLISH_CAPABILITIES.every(capability => payload.capabilities.includes(capability))
  }

  if (!Number.isInteger(payload.testProductId) || payload.testProductId <= 0) return false
  if (typeof payload.batchName !== 'string' || !payload.batchName.trim()) return false
  if (!payload.shop?.id || !payload.shop?.domain) return false
  return hasCompleteProducts(payload.products)
}

export function shouldApplyHostBatchName(batchName, batchNameMode) {
  return batchNameMode !== 'manual' && typeof batchName === 'string' && !!batchName.trim()
}
