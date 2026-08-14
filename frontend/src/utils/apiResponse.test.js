import { describe, expect, it } from 'vitest'
import { parseJsonResponse } from './apiResponse'

describe('parseJsonResponse', () => {
  it('把非 JSON 响应转换成包含 HTTP 状态和摘要的错误', async () => {
    const response = new Response('<html><h1>504 Gateway Time-out</h1></html>', {
      status: 504,
      headers: { 'content-type': 'text/html' }
    })

    await expect(parseJsonResponse(response, '生成视频')).rejects.toThrow(
      '生成视频失败：服务器返回非 JSON 响应，HTTP 504'
    )
  })
})
