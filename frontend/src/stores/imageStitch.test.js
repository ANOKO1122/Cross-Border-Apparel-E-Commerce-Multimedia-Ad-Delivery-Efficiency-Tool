import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useImageStitchStore } from './imageStitch'
import { DEFAULT_CANVAS_SIZE } from '@/utils/constants'

describe('imageStitch store layoutControls', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('初始化时兼容旧 p3 layoutRatios', () => {
    const store = useImageStitchStore()

    expect(store.layoutRatios.canvasSize).toBe(DEFAULT_CANVAS_SIZE)
    expect(store.layoutRatios.splitX).toBeCloseTo(2 / 3, 4)
    expect(store.layoutRatios.splitY).toBeCloseTo(1 / 2, 4)
    expect(store.getLayoutControls('p3').splitX).toBeCloseTo(store.layoutRatios.splitX, 4)
    expect(store.getLayoutControls('p3').splitY).toBeCloseTo(store.layoutRatios.splitY, 4)
  })

  it('updateSplitXFromLeftWidth 会回写到统一 layoutControls', () => {
    const store = useImageStitchStore()

    store.updateSplitXFromLeftWidth(720)

    expect(store.layoutRatios.splitX).toBeCloseTo(0.6, 3)
    expect(store.getLayoutControls('p3').splitX).toBeCloseTo(0.6, 3)
  })

  it('p4 自定义 layoutControls 后 currentCells 仍返回 4 个格子', () => {
    const store = useImageStitchStore()

    store.switchPuzzleType('p4')
    store.updateLayoutControl('p4', 'splitX', 0.58)
    store.updateLayoutControl('p4', 'rightSplitY1', 0.22)
    store.updateLayoutControl('p4', 'rightSplitY2', 0.74)

    const controls = store.getLayoutControls('p4')
    expect(controls.rightSplitY1).toBeLessThan(controls.rightSplitY2)
    expect(store.currentCells.cells).toHaveLength(4)
    store.currentCells.cells.forEach((cell) => {
      expect(cell.w).toBeGreaterThan(0)
      expect(cell.h).toBeGreaterThan(0)
    })
  })

  it('单图模式使用一个铺满画布的槽位', () => {
    const store = useImageStitchStore()

    store.switchPuzzleType('p1')

    expect(store.getSlotIds()).toEqual(['p1_single'])
    expect(store.currentCells.cells).toEqual([{ x: 0, y: 0, w: 1200, h: 1200 }])
    expect(store.isCanvasComplete()).toBe(false)
    store.setCanvasSlot('p1_single', 'material-1')
    expect(store.isCanvasComplete()).toBe(true)
  })

  it('素材每次生成成功后累计使用次数', () => {
    const store = useImageStitchStore()

    store.markMaterialsUsedInStitch(['material-1', 'material-2'])
    store.markMaterialsUsedInStitch(['material-1'])

    expect(store.getMaterialGenerationCount('material-1')).toBe(2)
    expect(store.getMaterialGenerationCount('material-2')).toBe(1)
    expect(store.usedInStitchMaterialIds.has('material-1')).toBe(true)

    store.clearUsedInStitchHistory()
    expect(store.getMaterialGenerationCount('material-1')).toBe(0)
  })

  it('槽位快照缺失时可按素材URL从商品映射恢复信息', () => {
    const store = useImageStitchStore()
    store.addMaterial({
      id: 'material-1',
      originalUrl: 'https://example.com/product-1.jpg?size=large',
    })
    store.setCanvasSlot('p3_left', 'material-1', null)

    const productInfo = store.resolveSlotProductInfo('p3_left', {
      'https://example.com/product-1.jpg': {
        productId: 'id-1',
        productSpu: 'spu-1',
      },
    })

    expect(productInfo).toEqual({
      productId: 'id-1',
      productSpu: 'spu-1',
      productImage: 'https://example.com/product-1.jpg?size=large',
    })
    expect(store.getSlotProductInfo('p3_left')).toEqual(productInfo)
    expect(store.getMaterialById('material-1').productInfo).toEqual(productInfo)
  })
})
