/**
 * 校验图片链接
 * @param {string} url - URL 字符串
 * @returns {boolean} 是否有效
 */
export const validateImageUrl = (url) => {
  if (!url || typeof url !== 'string') {
    console.log('validateImageUrl: 无效URL类型或空值:', url)
    return false
  }

  if (!url.match(/^https?:\/\//i)) {
    console.log('validateImageUrl: URL不以http/https开头:', url)
    return false
  }

  const imageExtensions = /\.(jpg|jpeg|png|webp|gif|bmp|tiff|svg)(\?.*)?$/i
  const isValid = imageExtensions.test(url)
  console.log('validateImageUrl: URL校验结果:', url, '->', isValid)
  return isValid
}

/**
 * 从URL获取文件名
 * @param {string} url - URL 字符串
 * @returns {string} 文件名
 */
export const getFileNameFromUrl = (url) => {
  try {
    const urlObj = new URL(url)
    const pathname = urlObj.pathname
    const segments = pathname.split('/')
    let filename = segments[segments.length - 1]

    if (!filename || !filename.includes('.')) {
      const timestamp = Date.now()
      filename = `image_${timestamp}.jpg`
    }

    return filename
  } catch (e) {
    const timestamp = Date.now()
    return `image_${timestamp}.jpg`
  }
}

/**
 * 处理文件名冲突，确保唯一性
 * @param {string} originalName - 原始文件名
 * @param {Set} usedNames - 已使用的文件名集合
 * @param {number} index - 当前索引
 * @returns {string} 唯一文件名
 */
export const getUniqueFileName = (originalName, usedNames, index) => {
  if (!usedNames.has(originalName)) {
    usedNames.add(originalName)
    return originalName
  }

  const nameParts = originalName.split('.')
  const extension = nameParts.length > 1 ? '.' + nameParts.pop() : ''
  const baseName = nameParts.join('.')
  const timestamp = Date.now()
  const uniqueName = `${baseName}_${timestamp}${extension}`

  usedNames.add(uniqueName)
  return uniqueName
}
