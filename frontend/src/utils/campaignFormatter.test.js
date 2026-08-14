import { describe, expect, it } from 'vitest'

import { formatDataForBackend } from './campaignFormatter'

describe('formatDataForBackend', () => {
  it('保留 ALL 性别契约值和固定商品ID兼容字段', () => {
    const result = formatDataForBackend({
      '建议受众-性别': '0',
      '固定部分商品ID': 'fixed-1\nfixed-2',
      '进阶赋能型受众': '关闭',
    })

    expect(result['建议受众-性别']).toBe('0')
    expect(result['固定部分商品ID']).toBe('fixed-1\nfixed-2')
  })
})
