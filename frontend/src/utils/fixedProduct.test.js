import { describe, expect, it } from 'vitest'

import { parseFixedProductIds, parseFixedProductSpus } from './fixedProduct'

describe('parseFixedProductSpus', () => {
  it('支持换行、空格、中英文逗号和顿号混合输入', () => {
    expect(parseFixedProductSpus('SPU-A,\nSPU-B， SPU-C、SPU-D；SPU-E; SPU-F')).toEqual([
      'SPU-A', 'SPU-B', 'SPU-C', 'SPU-D', 'SPU-E', 'SPU-F'
    ])
  })

  it('过滤空白项并保持输入顺序', () => {
    expect(parseFixedProductSpus('  SPU-2\n\nSPU-1  ')).toEqual(['SPU-2', 'SPU-1'])
  })

  it('SPU和ID去重并保持首次出现顺序', () => {
    expect(parseFixedProductSpus('SPU-B\nSPU-A\nSPU-B')).toEqual(['SPU-B', 'SPU-A'])
    expect(parseFixedProductIds('ID-2;ID-1;ID-2')).toEqual(['ID-2', 'ID-1'])
  })
})
