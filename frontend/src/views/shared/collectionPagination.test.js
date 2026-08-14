import { describe, expect, it } from 'vitest'

import {
  COLLECTION_BATCH_SIZE,
  chooseDefaultCollectionShop,
  getNextVisibleCount,
  isIntegrationShopLocked,
  normalizeCollectionItems,
  resolveIntegrationProductShop
} from './collectionPagination'

describe('collection pagination', () => {
  const shops = [
    { shopId: '155911', collectionsAvailable: false },
    { shopId: '2337210', collectionsAvailable: true },
    { shopId: '2392762', collectionsAvailable: true }
  ]

  it('每次只增加 10 条且不超过总数', () => {
    expect(COLLECTION_BATCH_SIZE).toBe(10)
    expect(getNextVisibleCount(10, 36)).toBe(20)
    expect(getNextVisibleCount(30, 36)).toBe(36)
    expect(getNextVisibleCount(36, 36)).toBe(36)
  })

  it('商品来源店铺可用时优先选择该店铺', () => {
    expect(chooseDefaultCollectionShop(shops, '2392762')?.shopId).toBe('2392762')
  })

  it('商品来源店铺不可用时选择首个有专辑店铺', () => {
    expect(chooseDefaultCollectionShop(shops, '155911')?.shopId).toBe('2337210')
  })

  it('非法专辑结果归一化为空数组', () => {
    expect(normalizeCollectionItems({ items: [] })).toEqual([])
    expect(normalizeCollectionItems(null)).toEqual([])
  })

  it('test-new 和 spu-publish 锁定宿主目标店铺', () => {
    expect(isIntegrationShopLocked('test-new', '', '2392762')).toBe(true)
    expect(isIntegrationShopLocked('general', 'spu-publish', '2392762')).toBe(true)
    expect(isIntegrationShopLocked('general', '', '2392762')).toBe(false)
    expect(isIntegrationShopLocked('general', 'spu-publish', '')).toBe(false)
  })

  it('商品匹配优先使用当前专辑投放店铺，未选择时回退宿主店铺', () => {
    const hostShop = { id: 'host-shop', name: '宿主店铺' }
    const selectedShop = { id: 'collection-shop', name: '专辑店铺' }

    expect(resolveIntegrationProductShop(selectedShop, hostShop)).toBe(selectedShop)
    expect(resolveIntegrationProductShop({ id: '' }, hostShop)).toBe(hostShop)
    expect(resolveIntegrationProductShop(null, null)).toBeNull()
  })
})
