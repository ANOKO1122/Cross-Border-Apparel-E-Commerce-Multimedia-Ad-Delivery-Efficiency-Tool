/**
 * 检测是否为视频链接
 * @param {string} url - URL 字符串
 * @returns {boolean} 是否为视频链接
 */
export const isVideoLink = (url) => {
  if (!url || typeof url !== 'string') return false
  const lowerUrl = url.toLowerCase()
  const videoFileExts = /\.(mp4|mov|avi|mkv|wmv|flv|webm|m4v|3gp|ogv|mpeg|mpg)(\?.*)?$/i
  const videoPlatforms = /(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|douyin\.com|bilibili\.com|dailymotion\.com|facebook\.com\/watch|instagram\.com\/(p|reel))/i
  const videoDownloadPath = /\/download\/.*\.(mp4|mov|avi|mkv|wmv|flv|webm|m4v)/i
  return videoFileExts.test(lowerUrl) || videoPlatforms.test(lowerUrl) || videoDownloadPath.test(lowerUrl)
}
