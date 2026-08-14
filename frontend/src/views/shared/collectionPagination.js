export const COLLECTION_BATCH_SIZE = 10

export function normalizeCollectionItems(items) {
  return Array.isArray(items) ? items : []
}

export function getNextVisibleCount(currentCount, totalCount) {
  return Math.min(currentCount + COLLECTION_BATCH_SIZE, totalCount)
}

export function chooseDefaultCollectionShop(shops, productSourceShopId) {
  const availableShops = (Array.isArray(shops) ? shops : []).filter(shop => shop.collectionsAvailable)
  return availableShops.find(shop => String(shop.shopId) === String(productSourceShopId || '')) || availableShops[0] || null
}

export function isIntegrationShopLocked(entryType, sessionMode, hostShopId) {
  return !!hostShopId && (entryType === 'test-new' || sessionMode === 'spu-publish')
}

export function resolveIntegrationProductShop(selectedShop, hostShop) {
  if (selectedShop?.id) return selectedShop
  return hostShop?.id ? hostShop : null
}
