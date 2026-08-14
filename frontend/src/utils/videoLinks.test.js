import { describe, expect, it } from 'vitest'
import { buildOrderedVideoLinks } from './videoLinks'

describe('buildOrderedVideoLinks', () => {
  it('keeps OSS URLs in the generated video order', () => {
    const videos = [
      { video_name: 'first.mp4', oss_url: 'https://cdn.example/first.mp4' },
      { video_name: 'second.mp4', oss_url: 'https://cdn.example/second.mp4' },
    ]

    expect(buildOrderedVideoLinks(videos)).toBe(
      'https://cdn.example/first.mp4\nhttps://cdn.example/second.mp4'
    )
  })

  it('rejects a result without an OSS URL', () => {
    expect(() => buildOrderedVideoLinks([
      { video_name: 'missing.mp4' },
    ])).toThrow('视频 missing.mp4 缺少 OSS 链接')
  })
})
