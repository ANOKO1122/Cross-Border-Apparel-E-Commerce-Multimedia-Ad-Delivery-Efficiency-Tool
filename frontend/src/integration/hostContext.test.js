import { describe, expect, it } from 'vitest'

import {
  isValidHostInitialize,
  normalizeHostInitialize,
  shouldApplyHostBatchName
} from './hostContext'

const expiresAt = '2030-01-01T00:00:00.000Z'

const makeSpuPublishContext = (overrides = {}) => ({
  schemaVersion: 1,
  sessionId: '550e8400-e29b-41d4-a716-446655440000',
  integrationToken: 'token',
  expiresAt,
  entryType: 'general',
  sessionMode: 'spu-publish',
  sourcePage: 'favorites',
  batchName: '',
  batchNameMode: 'manual',
  publisher: { id: 'user-1', name: 'Publisher' },
  shop: { id: 'shop-1', name: 'Shop', domain: 'shop.example.com' },
  adAccount: { id: 'mapping-1', accountCode: 'ACC', pixelId: 'pixel-1', domain: 'ads.example.com' },
  products: [{ spu: 'SPU-1', productId: 'PRODUCT-1', imageUrl: 'https://example.com/1.jpg' }],
  capabilities: [
    'personal-presets',
    'table-generate',
    'media-tools',
    'shop-collections',
    'shop-products-resolve',
    'test-product-context'
  ],
  ...overrides
})

describe('host initialize context', () => {
  it('接受完整 spu-publish 上下文并归一化嵌套 context', () => {
    const context = makeSpuPublishContext()
    const normalized = normalizeHostInitialize({
      integrationSessionId: context.sessionId,
      integrationToken: context.integrationToken,
      expiresAt: context.expiresAt,
      context: { ...context, sessionId: undefined, integrationToken: undefined, expiresAt: undefined }
    })

    expect(normalized.sessionId).toBe(context.sessionId)
    expect(normalized.sessionMode).toBe('spu-publish')
    expect(isValidHostInitialize(normalized, Date.parse('2029-01-01'))).toBe(true)
  })

  it.each([
    ['非法来源页', { sourcePage: 'unknown' }],
    ['非手工批次模式', { batchNameMode: 'auto' }],
    ['携带批次名', { batchName: 'must-not-fill' }],
    ['缺少广告账户', { adAccount: undefined }],
    ['商品缺少图片', { products: [{ spu: 'SPU-1', productId: 'PRODUCT-1' }] }],
    ['携带测品完成能力', { capabilities: [...makeSpuPublishContext().capabilities, 'test-completion'] }]
  ])('拒绝 spu-publish %s', (_label, overrides) => {
    expect(isValidHostInitialize(makeSpuPublishContext(overrides), Date.parse('2029-01-01'))).toBe(false)
  })

  it('普通 general 会话继续无需商品上下文', () => {
    expect(isValidHostInitialize({
      schemaVersion: 1,
      sessionId: '550e8400-e29b-41d4-a716-446655440000',
      integrationToken: 'token',
      expiresAt,
      entryType: 'general',
      capabilities: ['personal-presets'],
      publisher: { id: 'user-1', name: 'Publisher' }
    }, Date.parse('2029-01-01'))).toBe(true)
  })

  it('手工批次模式永不应用宿主批次名', () => {
    expect(shouldApplyHostBatchName('host-batch', 'manual')).toBe(false)
    expect(shouldApplyHostBatchName('', 'manual')).toBe(false)
    expect(shouldApplyHostBatchName('host-batch', '')).toBe(true)
  })
})
