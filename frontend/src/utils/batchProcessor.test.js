import { describe, expect, it } from 'vitest'

import { processBatchInput } from './batchProcessor'

describe('processBatchInput auto stitch grouping', () => {
  it('自动混拼按 1、3 规格对齐单图与拼图外链', () => {
    const formData = {
      商品ID: 'id-1\nid-2\nid-3\nid-4',
      商品SPU: 'spu-1\nspu-2\nspu-3\nspu-4',
      商品图片链接: 'https://example.com/single.jpg\nhttps://example.com/p3.jpg',
    }
    const store = {
      workflowMode: 'stitch_sync',
      isAutoStitch: true,
      carouselRotationEnabled: false,
      getStitchN: () => 3,
      getStitchLinkGroups: () => [
        { expectedCount: 1 },
        { expectedCount: 3 },
      ],
    }

    const result = processBatchInput(formData, store)

    expect(result).toHaveLength(2)
    expect(result[0]['商品ID']).toBe('id-1')
    expect(result[0]['商品图片链接']).toBe('https://example.com/single.jpg')
    expect(result[1]['商品ID']).toBe('id-2,id-3,id-4')
    expect(result[1]['商品图片链接']).toBe('https://example.com/p3.jpg')
  })

  it('按每条外链的拼图数量动态分组商品', () => {
    const formData = {
      商品ID: Array.from({ length: 8 }, (_, index) => `id-${index + 1}`).join('\n'),
      商品SPU: Array.from({ length: 8 }, (_, index) => `spu-${index + 1}`).join('\n'),
      商品图片链接: 'https://example.com/p3.jpg\nhttps://example.com/p5.jpg',
    }
    const store = {
      workflowMode: 'stitch_sync',
      isAutoStitch: true,
      carouselRotationEnabled: false,
      getStitchN: () => 3,
      getStitchLinkGroups: () => [
        { expectedCount: 3 },
        { expectedCount: 5 },
      ],
    }

    const result = processBatchInput(formData, store)

    expect(result).toHaveLength(2)
    expect(result[0]['商品ID']).toBe('id-1,id-2,id-3')
    expect(result[0]['商品SPU']).toBe('spu-1,spu-2,spu-3')
    expect(result[0]['商品图片链接']).toBe('https://example.com/p3.jpg')
    expect(result[1]['商品ID']).toBe('id-4,id-5,id-6,id-7,id-8')
    expect(result[1]['商品SPU']).toBe('spu-4,spu-5,spu-6,spu-7,spu-8')
    expect(result[1]['商品图片链接']).toBe('https://example.com/p5.jpg')
  })

  it('视频轮播模式继续按3:1分组', () => {
    const formData = {
      商品ID: 'id-1\nid-2\nid-3\nid-4\nid-5\nid-6',
      商品SPU: 'spu-1\nspu-2\nspu-3\nspu-4\nspu-5\nspu-6',
      商品图片链接: 'https://example.com/video-1.mp4\nhttps://example.com/video-2.mp4',
    }
    const store = {
      workflowMode: 'carousel',
      carouselRotationEnabled: true,
    }

    const result = processBatchInput(formData, store)

    expect(result).toHaveLength(2)
    expect(result[0]['商品ID']).toBe('id-1,id-2,id-3')
    expect(result[0]['商品图片链接']).toBe('https://example.com/video-1.mp4')
    expect(result[1]['商品ID']).toBe('id-4,id-5,id-6')
    expect(result[1]['商品图片链接']).toBe('https://example.com/video-2.mp4')
  })

  it('视频非轮播模式继续按1:1生成', () => {
    const formData = {
      商品ID: 'id-1\nid-2',
      商品SPU: 'spu-1\nspu-2',
      商品图片链接: 'https://example.com/video-1.mp4\nhttps://example.com/video-2.mp4',
    }
    const store = {
      workflowMode: 'carousel',
      carouselRotationEnabled: false,
    }

    const result = processBatchInput(formData, store)

    expect(result).toHaveLength(2)
    expect(result[0]['商品ID']).toBe('id-1')
    expect(result[0]['商品图片链接']).toBe('https://example.com/video-1.mp4')
    expect(result[1]['商品ID']).toBe('id-2')
    expect(result[1]['商品图片链接']).toBe('https://example.com/video-2.mp4')
  })

  it('自动混拼继续把固定商品ID透传到每个拼图组', () => {
    const formData = {
      商品ID: 'id-1\nid-2\nid-3\nid-4\nid-5\nid-6\nid-7\nid-8',
      商品SPU: 'spu-1\nspu-2\nspu-3\nspu-4\nspu-5\nspu-6\nspu-7\nspu-8',
      商品图片链接: 'https://example.com/p3.jpg\nhttps://example.com/p5.jpg',
      固定部分商品ID: 'fixed-1\nfixed-2',
    }
    const store = {
      workflowMode: 'stitch_sync',
      isAutoStitch: true,
      carouselRotationEnabled: false,
      getStitchN: () => 3,
      getStitchLinkGroups: () => [{ expectedCount: 3 }, { expectedCount: 5 }],
    }

    const result = processBatchInput(formData, store)

    expect(result).toHaveLength(2)
    expect(result.every(item => item['固定部分商品ID'] === 'fixed-1\nfixed-2')).toBe(true)
  })
})
