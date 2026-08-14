import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useIntegrationStore } from './integration'

const makeContext = (sessionId = '550e8400-e29b-41d4-a716-446655440000') => ({
  schemaVersion: 1,
  sessionId,
  integrationToken: 'token',
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  testProductId: 123,
  entryType: 'test-new',
  capabilities: ['personal-presets', 'table-generate', 'media-tools', 'shop-collections', 'test-completion'],
  batchName: '260716-Batch',
  publisher: { id: 'user-1', name: 'Tester' },
  shop: { id: 'shop-1', name: 'Shop', domain: 'shop.example.com' },
  adAccount: { id: 'account-1', accountCode: 'ACC', pixelId: 'pixel-1', domain: 'ads.example.com' },
  products: [{ spu: 'SPU1', productId: 'P1', imageUrl: 'https://example.com/1.jpg' }]
})

describe('integration store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('保存 batchName 且 token 仅保存在内存 store', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize(makeContext())
    expect(store.batchName).toBe('260716-Batch')
    expect(store.integrationToken).toBe('token')
    expect(store.isFBIntegrated).toBe(true)
    expect(store.adAccount.pixelId).toBe('pixel-1')
  })

  it('保存专辑店铺和用户新选广告账户供 iframe 组件共享', () => {
    const store = useIntegrationStore()

    store.setSelectedShop({ shopId: 2392762, name: 'Varaoras', shopDomain: 'shop.example.com' })
    store.setAdAccount({ id: 'mapping-2', accountCode: 'ACC-02', pixelId: 'pixel-2', domain: 'ads.example.com' })

    expect(store.selectedShop).toEqual({ id: '2392762', name: 'Varaoras', domain: 'shop.example.com' })
    expect(store.adAccount.accountCode).toBe('ACC-02')

    store.clearIntegrationContext()
    expect(store.selectedShop.id).toBe('')
    expect(store.adAccount.id).toBe('')
  })

  it('忽略同一 session 的重复初始化', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize(makeContext())
    const result = store.applyHostInitialize({ ...makeContext(), batchName: 'overwritten' })
    expect(result.duplicate).toBe(true)
    expect(store.batchName).toBe('260716-Batch')
  })

  it('同一 session 的较新初始化只刷新 token', () => {
    const store = useIntegrationStore()
    const initial = makeContext()
    store.applyHostInitialize(initial)
    const result = store.applyHostInitialize({
      ...initial,
      integrationToken: 'new-token',
      expiresAt: new Date(new Date(initial.expiresAt).getTime() + 60_000).toISOString(),
      batchName: 'must-not-overwrite'
    })
    expect(result.tokenRefreshed).toBe(true)
    expect(store.integrationToken).toBe('new-token')
    expect(store.batchName).toBe('260716-Batch')
  })

  it('不同 session 初始化会报告 sessionChanged', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize(makeContext())
    const result = store.applyHostInitialize(makeContext('6ba7b810-9dad-41d1-80b4-00c04fd430c8'))
    expect(result.sessionChanged).toBe(true)
  })

  it('保存通用入口 capabilities 且不要求测品上下文', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize({
      sessionId: '550e8400-e29b-41d4-a716-446655440000',
      integrationToken: 'token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      entryType: 'general',
      capabilities: ['personal-presets', 'table-generate', 'media-tools'],
      publisher: { id: 'user-1', name: 'Tester' }
    })
    expect(store.entryType).toBe('general')
    expect(store.testProductId).toBeNull()
    expect(store.hasCapability('personal-presets')).toBe(true)
    expect(store.hasCapability('shop-collections')).toBe(false)
  })

  it('保存 spu-publish 模式并明确禁用测品完成副作用', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize({
      sessionId: '550e8400-e29b-41d4-a716-446655440000',
      integrationToken: 'token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      entryType: 'general',
      sessionMode: 'spu-publish',
      sourcePage: 'spu-top',
      batchName: '',
      batchNameMode: 'manual',
      capabilities: ['personal-presets', 'table-generate', 'shop-collections'],
      publisher: { id: 'user-1', name: 'Tester' }
    })

    expect(store.isSpuPublish).toBe(true)
    expect(store.sourcePage).toBe('spu-top')
    expect(store.batchNameMode).toBe('manual')
    expect(store.canCompleteTestSession).toBe(false)

    store.enterPending()
    expect(store.sessionMode).toBe('')
    expect(store.sourcePage).toBe('')
    expect(store.batchNameMode).toBe('')
  })

  it('只有 test-new 且具备 capability 时允许测品完成', () => {
    const store = useIntegrationStore()
    store.applyHostInitialize(makeContext())
    expect(store.canCompleteTestSession).toBe(true)
  })
})
