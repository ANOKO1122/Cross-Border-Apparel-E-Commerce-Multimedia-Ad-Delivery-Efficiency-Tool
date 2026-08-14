import { describe, expect, it } from 'vitest'

import {
  assignAdArchitecture,
  buildArchitecturePreview,
  classifyMediaKind,
  extractPrimarySpu,
  getAdArchitectureConfig,
  getArchitectureSummary,
  nextFailedMediaUrls,
} from './adArchitecture'
import { processBatchInput } from './batchProcessor'

describe('ad architecture', () => {
  it('groups 11 ads into two campaigns with 3 ad sets and 2 ads per ad set', () => {
    const records = Array.from({ length: 11 }, (_, index) => ({ 商品ID: `id-${index + 1}` }))
    const result = assignAdArchitecture(records, {
      campaignMode: 'custom',
      adSetsPerCampaign: 3,
      adsPerAdSet: 2,
    })

    expect(result.map(item => item.architecture.campaignIndex)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2])
    expect(result.map(item => item.architecture.adSetSequence)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6])
  })

  it('uses one campaign and one ad per ad set by default', () => {
    const formData = {}
    const config = getAdArchitectureConfig(formData)
    const result = assignAdArchitecture([{}, {}, {}], config)

    expect(config).toEqual({
      campaignMode: 'all',
      adSetsPerCampaign: null,
      adsPerAdSet: 1,
      budgetLevel: 'adSet',
    })
    expect(result.map(item => item.architecture.campaignIndex)).toEqual([1, 1, 1])
    expect(result.map(item => item.architecture.adSetSequence)).toEqual([1, 2, 3])
  })

  it('builds current names and summary from the same assignments', () => {
    const formData = {
      发布人: 'Mankit',
      账户编号: 'ACC01',
      产品批次名: '夏季新品7.26',
      素材形式: '单图',
      投放国家: ['US'],
      投放区域: ['ca'],
      最小年龄: 25,
      最大年龄: 45,
      '广告架构-系列模式': 'custom',
      '广告架构-每系列广告组数': 1,
      '广告架构-每广告组广告数': 2,
    }
    const records = [
      { ...formData, 商品ID: 'id-1', 商品SPU: 'spu-1', 商品图片链接: 'https://cdn.example/one.jpg' },
      { ...formData, 商品ID: 'id-2', 商品SPU: 'spu-2', 商品图片链接: 'https://cdn.example/two.jpg' },
      { ...formData, 商品ID: 'id-3', 商品SPU: 'spu-3', 商品图片链接: 'https://cdn.example/three.jpg' },
    ]
    const preview = buildArchitecturePreview(records, formData, '260726')

    expect(preview[0].campaignName).toBe('Mankit-ACC01-260726-夏季新品7.26-Test-01')
    expect(preview[1].adSetName).toBe('test-260726-USca-2545-1')
    expect(preview[2].campaignName).toBe('Mankit-ACC01-260726-夏季新品7.26-Test-02')
    expect(preview[2].adName).toBe('Mankit-26072603-夏季新品7.26-单图')
    expect(preview[0].primarySpu).toBe('spu-1')
    expect(preview[0].mediaKind).toBe('image')
    expect(preview[0].rowKey).toContain('https://cdn.example/one.jpg')
    expect(getArchitectureSummary(preview)).toEqual({ ads: 3, campaigns: 2, adSets: 2 })
  })

  it('reuses the first SPU fallback name for ads in the same ad set', () => {
    const formData = {
      发布人: 'Mankit',
      账户编号: 'ACC01',
      产品批次名: 'Batch',
      '广告架构-每广告组广告数': 2,
    }
    const preview = buildArchitecturePreview([
      { ...formData, 商品SPU: 'spu-1' },
      { ...formData, 商品SPU: 'spu-2' },
    ], formData, '260726')

    expect(preview[0].adSetName).toBe('test-spu-1_AdSet-1')
    expect(preview[1].adSetName).toBe('test-spu-1_AdSet-1')
  })

  it('previews the selected budget column and default budget value', () => {
    const formData = {
      发布人: 'Mankit',
      账户编号: 'ACC01',
      产品批次名: 'Batch',
      '广告架构-预算层级': 'campaign',
    }
    const preview = buildArchitecturePreview([{ ...formData, 商品SPU: 'spu-1' }], formData, '260726')

    expect(preview[0].campaignBudget).toBe('10')
    expect(preview[0].adSetBudget).toBe('')
  })

  it('extracts primary SPU for standard, stitch and carousel grouped records', () => {
    expect(extractPrimarySpu('cjsc-1')).toBe('cjsc-1')
    expect(extractPrimarySpu('cjsc-1,cjsc-2,cjsc-3')).toBe('cjsc-1')
    expect(extractPrimarySpu('  cjsc-a , cjsc-b ')).toBe('cjsc-a')
    expect(extractPrimarySpu('')).toBe('')

    const formData = {
      发布人: 'Mankit',
      账户编号: 'ACC01',
      产品批次名: 'Batch',
      素材形式: '拼图',
    }
    const stitchPreview = buildArchitecturePreview([
      {
        ...formData,
        商品SPU: 'spu-a,spu-b,spu-c',
        商品图片链接: 'https://cdn.example/stitch.jpg',
      },
    ], formData, '260726')
    expect(stitchPreview[0].primarySpu).toBe('spu-a')

    const carouselPreview = buildArchitecturePreview([
      {
        ...formData,
        素材形式: '轮播视频',
        商品SPU: 'v1,v2,v3',
        商品图片链接: 'https://cdn.example/video.mp4',
      },
    ], formData, '260726', {
      workflowMode: 'carousel',
      isVideoLink: () => true,
    })
    expect(carouselPreview[0].primarySpu).toBe('v1')
    expect(carouselPreview[0].mediaKind).toBe('video')
  })

  it('classifies media kinds without inventing video thumbnails', () => {
    expect(classifyMediaKind('', 'standard')).toBe('empty')
    expect(classifyMediaKind('not-a-url', 'standard')).toBe('invalid')
    expect(classifyMediaKind('https://cdn.example/a.jpg', 'standard')).toBe('image')
    expect(classifyMediaKind('https://cdn.example/a.jpg', 'carousel')).toBe('video')
    expect(classifyMediaKind(
      'https://cdn.example/a.mp4',
      'standard',
      (url) => url.endsWith('.mp4')
    )).toBe('video')
  })

  it('clears failed thumbnail URLs only after the material-link input changes', () => {
    const failed = new Set(['https://cdn.example/a.jpg'])
    expect(nextFailedMediaUrls(failed, false)).toEqual(failed)
    expect(nextFailedMediaUrls(failed, true)).toEqual(new Set())
  })

  it('uses final auto-stitch groups for preview primary SPU', () => {
    const formData = {
      商品ID: 'id-1\nid-2\nid-3\nid-4',
      商品SPU: 'spu-1\nspu-2\nspu-3\nspu-4',
      商品图片链接: 'https://cdn.example/single.jpg\nhttps://cdn.example/stitch.jpg',
      发布人: 'Tester',
      账户编号: 'ACC01',
      产品批次名: 'Batch',
    }
    const store = {
      workflowMode: 'stitch_sync',
      isAutoStitch: true,
      carouselRotationEnabled: false,
      getStitchN: () => 3,
      getStitchLinkGroups: () => [{ expectedCount: 1 }, { expectedCount: 3 }],
    }
    const records = processBatchInput(formData, store, { silent: true })
    const preview = buildArchitecturePreview(records, formData, '260806', {
      workflowMode: store.workflowMode,
    })

    expect(preview.map(row => row.primarySpu)).toEqual(['spu-1', 'spu-2'])
  })

  it('uses final carousel 3:1 groups for preview primary SPU', () => {
    const formData = {
      商品ID: 'id-1\nid-2\nid-3\nid-4\nid-5\nid-6',
      商品SPU: 'spu-1\nspu-2\nspu-3\nspu-4\nspu-5\nspu-6',
      商品图片链接: 'https://cdn.example/v1.mp4\nhttps://cdn.example/v2.mp4',
      发布人: 'Tester',
      账户编号: 'ACC01',
      产品批次名: 'Batch',
    }
    const store = {
      workflowMode: 'carousel',
      carouselRotationEnabled: true,
    }
    const records = processBatchInput(formData, store, { silent: true })
    const preview = buildArchitecturePreview(records, formData, '260806', {
      workflowMode: store.workflowMode,
      isVideoLink: () => true,
    })

    expect(preview.map(row => row.primarySpu)).toEqual(['spu-1', 'spu-4'])
    expect(preview.every(row => row.mediaKind === 'video')).toBe(true)
  })
})
