export function buildOrderedVideoLinks(videos) {
  if (!Array.isArray(videos)) {
    throw new TypeError('视频结果必须是数组')
  }

  return videos.map((video) => {
    if (!video?.oss_url) {
      throw new Error(`视频 ${video?.video_name || ''} 缺少 OSS 链接`)
    }
    return video.oss_url
  }).join('\n')
}
