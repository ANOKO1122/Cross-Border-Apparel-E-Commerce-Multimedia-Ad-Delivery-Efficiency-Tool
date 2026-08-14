import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  info: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  alert: vi.fn(),
  confirm: vi.fn(),
}))

vi.mock('element-plus', () => ({
  ElMessage: {
    info: mocks.info,
    warning: mocks.warning,
    success: mocks.success,
  },
  ElMessageBox: {
    alert: mocks.alert,
    confirm: mocks.confirm,
  },
}))

import { useAdCampaignStore } from './adCampaign'

const makeImageLinks = (count) => {
  return Array.from({ length: count }, (_, index) => ({
    link: `https://example.com/image-${count}-${index + 1}.jpg`,
    productInfo: {
      productId: `id-${count}-${index + 1}`,
      productSpu: `spu-${count}-${index + 1}`,
    },
  }))
}

describe('adCampaign store stitch sync automation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('从拼图页同步 5 拼外链时默认进入自动混拼', async () => {
    const store = useAdCampaignStore()

    const synced = await store.addExternalLink(
      'https://example.com/external-5',
      makeImageLinks(5),
      { pieceCount: 5, stitchRatio: '5:1' }
    )

    expect(synced).toBe(true)
    expect(store.workflowMode).toBe('stitch_sync')
    expect(store.stitchRatio).toBe('auto')
    expect(store.syncSource).toBe('stitch')
    expect(store.productDataMapping.externalLinks).toHaveLength(1)
    expect(store.productDataMapping.externalLinks[0].pieceCount).toBe(5)
    expect(store.productDataMapping.externalLinks[0].productInfo).toHaveLength(5)
    expect(store.formData['商品图片链接']).toBe('https://example.com/external-5')
  })

  it('单图外链以 1:1 规格进入自动混拼', async () => {
    const store = useAdCampaignStore()

    const synced = await store.addExternalLink(
      'https://example.com/external-1',
      makeImageLinks(1),
      { pieceCount: 1, stitchRatio: '1:1' }
    )

    expect(synced).toBe(true)
    expect(store.stitchRatio).toBe('auto')
    expect(store.productDataMapping.externalLinks[0]).toMatchObject({
      pieceCount: 1,
      stitchRatio: '1:1',
    })
    expect(store.getStitchLinkGroups().map(group => group.expectedCount)).toEqual([1])
    store.formData['商品ID'] = 'id-1-1'
    expect(store.validateStrictStitch()).toBe(true)
  })

  it('自动混拼对齐同时支持单图与多拼', async () => {
    const store = useAdCampaignStore()

    await store.addExternalLink(
      'https://example.com/external-1',
      makeImageLinks(1),
      { pieceCount: 1, stitchRatio: '1:1' }
    )
    await store.addExternalLink(
      'https://example.com/external-3',
      makeImageLinks(3),
      { pieceCount: 3, stitchRatio: '3:1' }
    )
    store.formData['商品ID'] = 'old-1\nold-2\nold-3\nold-4'

    store.alignData()

    expect(store.formData['商品ID'].split('\n')).toHaveLength(4)
    expect(store.formData['商品SPU'].split('\n')).toHaveLength(4)
    expect(store.formData['商品ID']).toContain('id-1-1')
    expect(store.formData['商品ID']).toContain('id-3-3')
  })

  it('手动切换到拼图模式时默认选择自动混拼', async () => {
    const store = useAdCampaignStore()
    store.stitchRatio = '3:1'

    const changed = await store.handleModeChange('stitch_sync')

    expect(changed).toBe(true)
    expect(store.workflowMode).toBe('stitch_sync')
    expect(store.stitchRatio).toBe('auto')
    expect(mocks.info).toHaveBeenCalledWith('已切换到拼图对齐模式，将按每条外链的拼图规格自动对齐')
  })

  it('切换到非轮播视频投放时显示1:1提示且素材形式为单图', async () => {
    const store = useAdCampaignStore()

    const changed = await store.handleModeChange('carousel')

    expect(changed).toBe(true)
    expect(store.workflowMode).toBe('carousel')
    expect(store.formData['素材形式']).toBe('单图')
    expect(mocks.info).toHaveBeenCalledWith('已切换到视频广告投放（非轮播模式），将按1:1生成表格')
  })

  it('切换到轮播视频投放时显示3:1提示且素材形式为轮播视频', async () => {
    const store = useAdCampaignStore()
    store.carouselRotationEnabled = true

    const changed = await store.handleModeChange('carousel')

    expect(changed).toBe(true)
    expect(store.workflowMode).toBe('carousel')
    expect(store.formData['素材形式']).toBe('轮播视频')
    expect(mocks.info).toHaveBeenCalledWith('已切换到视频广告投放（轮播模式），将按3:1生成表格')
  })

  it('FB商品源映射在视频切换到拼图模式时保留且不弹清理确认', async () => {
    const store = useAdCampaignStore()
    store.workflowMode = 'carousel'
    store.buildImageToProductMapping(
      ['id-1'],
      ['spu-1'],
      ['https://example.com/product-1.jpg']
    )

    const changed = await store.handleModeChange('stitch_sync')

    expect(changed).toBe(true)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(store.productDataMapping.imageToProduct['https://example.com/product-1.jpg']).toEqual({
      productId: 'id-1',
      productSpu: 'spu-1',
    })
    expect(store.productDataMapping.productIds).toEqual(['id-1'])
    expect(store.productDataMapping.productSpus).toEqual(['spu-1'])
  })

  it('确认清理旧拼图外链时仍保留FB商品源映射', async () => {
    const store = useAdCampaignStore()
    store.workflowMode = 'carousel'
    store.buildImageToProductMapping(
      ['id-1'],
      ['spu-1'],
      ['https://example.com/product-1.jpg']
    )
    store.productDataMapping.externalLinks = [{ externalLink: 'https://example.com/old-stitch.jpg' }]
    mocks.confirm.mockResolvedValueOnce(true)

    const changed = await store.handleModeChange('stitch_sync')

    expect(changed).toBe(true)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(store.productDataMapping.externalLinks).toEqual([])
    expect(store.productDataMapping.imageToProduct['https://example.com/product-1.jpg']).toEqual({
      productId: 'id-1',
      productSpu: 'spu-1',
    })
    expect(store.productDataMapping.productIds).toEqual(['id-1'])
    expect(store.productDataMapping.productSpus).toEqual(['spu-1'])
  })

  it('视频来源的首张拼图外链替换旧视频链接', async () => {
    const store = useAdCampaignStore()
    store.workflowMode = 'stitch_sync'
    store.syncSource = 'video'
    store.formData['商品图片链接'] = 'https://example.com/video-1.mp4'

    await store.addExternalLink(
      'https://example.com/external-3',
      makeImageLinks(3),
      { pieceCount: 3, stitchRatio: '3:1' }
    )

    expect(store.formData['商品图片链接']).toBe('https://example.com/external-3')
    expect(store.productDataMapping.externalLinks).toHaveLength(1)
    expect(store.syncSource).toBe('stitch')
  })

  it('FB商品上下文首次填表，重新挂载时不覆盖拼图外链', () => {
    const store = useAdCampaignStore()
    const productIds = ['id-1', 'id-2', 'id-3']
    const productSpus = ['spu-1', 'spu-2', 'spu-3']
    const productImages = [
      'https://example.com/product-1.jpg',
      'https://example.com/product-2.jpg',
      'https://example.com/product-3.jpg',
    ]

    expect(store.applyHostProductContext(productIds, productSpus, productImages)).toBe(true)
    expect(store.syncSource).toBe('host')
    expect(store.formData['商品图片链接']).toBe(productImages.join('\n'))

    store.syncSource = 'stitch'
    store.formData['商品图片链接'] = 'https://example.com/stitch.jpg'
    store.formData['商品ID'] = 'aligned-1\naligned-2\naligned-3'

    expect(store.applyHostProductContext(productIds, productSpus, productImages)).toBe(false)
    expect(store.formData['商品图片链接']).toBe('https://example.com/stitch.jpg')
    expect(store.formData['商品ID']).toBe('aligned-1\naligned-2\naligned-3')
    expect(store.productDataMapping.imageToProduct['https://example.com/product-1.jpg']).toEqual({
      productId: 'id-1',
      productSpu: 'spu-1',
    })
  })

  it('新FB业务上下文清理旧持久化模式并回到标准模式', () => {
    const store = useAdCampaignStore()
    store.workflowMode = 'stitch_sync'
    store.stitchRatio = '5:1'
    store.carouselRotationEnabled = true
    store.syncSource = 'stitch'
    store.formData['投放区域'] = ['worldwide']
    store.productDataMapping.externalLinks = [{ externalLink: 'https://example.com/old.jpg' }]

    store.clearHostBusinessContext()

    expect(store.workflowMode).toBe('standard')
    expect(store.stitchRatio).toBe('auto')
    expect(store.carouselRotationEnabled).toBe(false)
    expect(store.syncSource).toBe('none')
    expect(store.formData['投放区域']).toEqual([])
    expect(store.productDataMapping.externalLinks).toEqual([])
    expect(store.formData['素材形式']).toBe('单图')
    expect(store.fixedProductSpus).toBe('')
    expect(store.formData['固定部分商品ID']).toBe('')
    expect(store.fbDefaultsApplied).toBe(false)
  })

  it('FB默认值使用广告账户配置且每个会话只应用一次', () => {
    const store = useAdCampaignStore()
    store.clearHostBusinessContext('session-1')

    expect(store.applyFBDefaults({
      adAccount: { accountCode: 'ACC-01', pixelId: 'pixel-01', domain: 'https://ads.example.com/' },
      shop: { name: 'Varaoras', domain: 'shop.example.com' },
      sessionId: 'session-1'
    })).toBe(true)

    expect(store.formData['账户编号']).toBe('ACC-01')
    expect(store.formData['像素']).toBe('pixel-01')
    expect(store.formData['广告域名']).toBe('ads.example.com')
    expect(store.formData['投放国家']).toEqual([])
    expect(store.formData['投放区域']).toEqual(['eea', 'nafta'])
    expect(store.formData['排除国家'].length).toBeGreaterThan(100)
    expect(store.formData['最小年龄']).toBe(18)
    expect(store.formData['最大年龄']).toBe(35)
    expect(store.formData['建议受众-性别']).toBe('2')
    expect(store.formData['标题']).toBe('Hot sale')
    expect(store.formData['受益人']).toBe('Varaoras')

    store.formData['标题'] = '手工标题'
    expect(store.applyFBDefaults({ adAccount: { accountCode: 'ACC-02' }, sessionId: 'session-1' })).toBe(false)
    expect(store.formData['标题']).toBe('手工标题')
  })

  it('FB默认值和商品上下文拒绝旧session异步结果', () => {
    const store = useAdCampaignStore()
    store.clearHostBusinessContext('session-new')

    expect(store.applyFBDefaults({
      adAccount: { accountCode: 'OLD', pixelId: 'old-pixel', domain: 'old.example.com' },
      sessionId: 'session-old'
    })).toBe(false)
    expect(store.applyHostProductContext(
      ['old-id'],
      ['old-spu'],
      ['https://example.com/old.jpg'],
      'session-old'
    )).toBe(false)
    expect(store.formData['账户编号']).toBe('')
    expect(store.formData['商品ID']).toBe('')
  })

  it('固定SPU全部匹配后写入兼容ID字段，缺失时阻止生成', () => {
    const store = useAdCampaignStore()
    store.setFixedProductSpus('SPU-A\nSPU-B')
    store.setFixedProductMatchResult({
      shopId: 'shop-1',
      requestedSpus: ['SPU-A', 'SPU-B'],
      items: [
        { spu: 'SPU-B', productId: 'ID-B' },
        { spu: 'SPU-A', productId: 'ID-A' },
      ],
      missingSpus: []
    })

    expect(store.fixedProductMatch.status).toBe('success')
    expect(store.formData['固定部分商品ID']).toBe('ID-A\nID-B')
    expect(store.validateFixedProductMatch()).toBe(true)

    store.setFixedProductSpus('SPU-A\nSPU-MISSING')
    store.setFixedProductMatchResult({
      shopId: 'shop-1',
      requestedSpus: ['SPU-A', 'SPU-MISSING'],
      items: [{ spu: 'SPU-A', productId: 'ID-A' }],
      missingSpus: []
    })
    expect(store.fixedProductMatch.status).toBe('partial')
    expect(store.fixedProductMatch.missingSpus).toEqual(['SPU-MISSING'])
    expect(store.formData['固定部分商品ID']).toBe('')
    expect(store.validateFixedProductMatch()).toBe(false)
  })

  it('重复写入等价固定SPU时保留已完成的匹配结果', () => {
    const store = useAdCampaignStore()
    store.setFixedProductSpus('SPU-A\nSPU-B')
    store.setFixedProductMatchResult({
      shopId: 'shop-1',
      requestedSpus: ['SPU-A', 'SPU-B'],
      items: [
        { spu: 'SPU-A', productId: 'ID-A' },
        { spu: 'SPU-B', productId: 'ID-B' },
      ],
    })

    store.setFixedProductSpus(' SPU-A, SPU-B ')

    expect(store.fixedProductMatch.status).toBe('success')
    expect(store.formData['固定部分商品ID']).toBe('ID-A\nID-B')
    expect(store.validateFixedProductMatch()).toBe(true)
  })

  it('店铺变化时可显式使固定商品匹配失效', () => {
    const store = useAdCampaignStore()
    store.setFixedProductSpus('SPU-A')
    store.setFixedProductMatchResult({
      shopId: 'shop-1',
      requestedSpus: ['SPU-A'],
      items: [{ spu: 'SPU-A', productId: 'ID-A' }],
    })

    store.invalidateFixedProductMatch()

    expect(store.fixedProductMatch.status).toBe('idle')
    expect(store.formData['固定部分商品ID']).toBe('')
  })

  it('普通商品匹配按响应顺序回填ID和图片并重建商品映射', () => {
    const store = useAdCampaignStore()
    store.formData['商品SPU'] = 'SPU-A, SPU-B'

    store.applyResolvedProductContext([
      { spu: 'SPU-A', productId: 'ID-A', imageUrl: 'https://example.com/a.jpg' },
      { spu: 'SPU-B', productId: 'ID-B', imageUrl: 'https://example.com/b.jpg' },
    ])

    expect(store.formData['商品SPU']).toBe('SPU-A\nSPU-B')
    expect(store.formData['商品ID']).toBe('ID-A\nID-B')
    expect(store.formData['商品图片链接']).toBe('https://example.com/a.jpg\nhttps://example.com/b.jpg')
    expect(store.productDataMapping.imageToProduct['https://example.com/b.jpg']).toEqual({
      productId: 'ID-B',
      productSpu: 'SPU-B',
    })

    store.clearResolvedProductContext()
    expect(store.formData['商品SPU']).toBe('SPU-A\nSPU-B')
    expect(store.formData['商品ID']).toBe('')
    expect(store.formData['商品图片链接']).toBe('')
    expect(store.productDataMapping.imageToProduct).toEqual({})
  })

  it('选择广告账户一次性回填账户缩写、像素和规范化域名', () => {
    const store = useAdCampaignStore()

    store.applySelectedAdAccount({
      accountCode: 'ACC-02',
      pixelId: 'tp:pixel-02',
      domain: 'https://ads.example.com/',
    })

    expect(store.formData['账户编号']).toBe('ACC-02')
    expect(store.formData['像素']).toBe('pixel-02')
    expect(store.formData['广告域名']).toBe('ads.example.com')
  })

  it('固定商品允许跳过SPU直接使用手工ID，保留SPU时给出提示', () => {
    const store = useAdCampaignStore()

    store.setFixedProductIdsManual('ID-A\nID-B')
    expect(store.fixedProductMatch.status).toBe('manual')
    expect(store.validateFixedProductMatch()).toBe(true)

    store.fixedProductSpus = 'SPU-A\nSPU-B'
    expect(store.validateFixedProductMatch()).toBe(true)
    expect(mocks.warning).toHaveBeenCalledWith('当前将使用手工填写的固定商品ID，不采用左侧SPU匹配关系')

    store.setFixedProductSpus('SPU-C')
    expect(store.fixedProductMatch.status).toBe('idle')
    expect(store.formData['固定部分商品ID']).toBe('')
  })

  it('没有固定SPU时直接填写兼容ID字段也允许生成', () => {
    const store = useAdCampaignStore()
    store.formData['固定部分商品ID'] = 'ID-A\nID-B'

    expect(store.fixedProductMatch.status).toBe('idle')
    expect(store.validateFixedProductMatch()).toBe(true)
  })

  it('已在拼图模式时回传比例不会覆盖当前人工选择', async () => {
    const store = useAdCampaignStore()
    store.workflowMode = 'stitch_sync'
    store.stitchRatio = '3:1'

    await store.addExternalLink(
      'https://example.com/external-5',
      makeImageLinks(5),
      { pieceCount: 5, stitchRatio: '5:1' }
    )

    expect(store.stitchRatio).toBe('3:1')
    expect(store.productDataMapping.externalLinks[0].pieceCount).toBe(5)
  })

  it('已有 3:1 拼图同步数据时追加 5:1 会保留旧数据并自动进入混拼', async () => {
    const store = useAdCampaignStore()

    await store.addExternalLink(
      'https://example.com/external-3',
      makeImageLinks(3),
      { pieceCount: 3, stitchRatio: '3:1' }
    )

    store.formData['商品ID'] = 'old-id-1\nold-id-2\nold-id-3'
    store.formData['商品SPU'] = 'old-spu-1\nold-spu-2\nold-spu-3'

    const synced = await store.addExternalLink(
      'https://example.com/external-5',
      makeImageLinks(5),
      { pieceCount: 5, stitchRatio: '5:1' }
    )

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(synced).toBe(true)
    expect(store.workflowMode).toBe('stitch_sync')
    expect(store.stitchRatio).toBe('auto')
    expect(store.productDataMapping.externalLinks).toHaveLength(2)
    expect(store.productDataMapping.externalLinks.map(item => item.pieceCount)).toEqual([3, 5])
    expect(store.formData['商品图片链接']).toBe('https://example.com/external-3\nhttps://example.com/external-5')
    expect(store.formData['商品ID']).toBe('old-id-1\nold-id-2\nold-id-3')
    expect(store.formData['商品SPU']).toBe('old-spu-1\nold-spu-2\nold-spu-3')
  })

  it('自动混拼按表单外链顺序解析每组商品数量', async () => {
    const store = useAdCampaignStore()

    await store.addExternalLink(
      'https://example.com/external-3',
      makeImageLinks(3),
      { pieceCount: 3, stitchRatio: '3:1' }
    )
    await store.addExternalLink(
      'https://example.com/external-5',
      makeImageLinks(5),
      { pieceCount: 5, stitchRatio: '5:1' }
    )

    const groups = store.getStitchLinkGroups([
      'https://example.com/external-5',
      'https://example.com/external-3',
    ])

    expect(groups.map(group => group.expectedCount)).toEqual([5, 3])
    expect(groups.every(group => group.valid)).toBe(true)
  })

  it('自动混拼按各外链拼图数量之和校验商品总数', async () => {
    const store = useAdCampaignStore()

    await store.addExternalLink(
      'https://example.com/external-3',
      makeImageLinks(3),
      { pieceCount: 3, stitchRatio: '3:1' }
    )
    await store.addExternalLink(
      'https://example.com/external-5',
      makeImageLinks(5),
      { pieceCount: 5, stitchRatio: '5:1' }
    )
    store.formData['商品ID'] = Array.from({ length: 8 }, (_, index) => `id-${index + 1}`).join('\n')

    expect(store.validateStrictStitch()).toBe(true)

    store.formData['商品ID'] = Array.from({ length: 7 }, (_, index) => `id-${index + 1}`).join('\n')
    expect(store.validateStrictStitch()).toBe(false)
    expect(mocks.alert).toHaveBeenCalledWith(
      expect.stringContaining('需要 8 个商品ID'),
      '校验失败',
      expect.any(Object)
    )
  })
})
