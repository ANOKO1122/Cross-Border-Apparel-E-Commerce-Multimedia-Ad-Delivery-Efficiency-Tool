import { ElMessage } from 'element-plus'

/**
 * Base64 转 Blob
 * @param {string} base64Data - Base64 编码的数据
 * @param {string} mimeType - MIME 类型
 * @returns {Blob} Blob 对象
 */
export const base64toBlob = (base64Data, mimeType) => {
  const byteCharacters = atob(base64Data)
  const byteNumbers = new Array(byteCharacters.length)
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i)
  }
  const byteArray = new Uint8Array(byteNumbers)
  return new Blob([byteArray], { type: mimeType })
}

/**
 * 下载文件函数
 *
 * 技术原理：
 * 1. 使用 Blob URL 创建一个临时的下载链接
 * 2. 创建 <a> 元素并设置 download 属性
 * 3. 模拟点击触发下载
 * 4. 清理临时元素和 URL
 *
 * 错误处理优化：
 * - 捕获 InvalidStateError（浏览器阻止下载）
 * - 捕获文件名过长或非法字符导致的错误
 * - 捕获其他可能的系统级写入错误
 * - 使用 ElMessage.error 显示友好的错误提示
 *
 * @param {Blob} blob - 要下载的文件 Blob 对象
 * @param {string} filename - 文件名
 * @returns {boolean} 是否下载成功
 */
export const downloadFile = (blob, filename) => {
  try {
    const url = window.URL.createObjectURL(blob)

    const link = document.createElement('a')
    link.href = url
    link.download = filename

    document.body.appendChild(link)

    link.click()

    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)

    return true
  } catch (error) {
    console.error('文件下载失败:', error)

    let errorMessage = '导出失败，'

    if (error.name === 'InvalidStateError' || error.message.includes('InvalidState')) {
      errorMessage += '请检查浏览器是否拦截了下载，或者尝试允许自动下载。'
    } else if (error.message.includes('filename') || error.message.includes('name')) {
      errorMessage += `文件名可能包含非法字符或过长（"${filename}"），请检查文件名。`
    } else if (error.message.includes('quota') || error.message.includes('storage')) {
      errorMessage += '存储空间可能不足，请清理磁盘空间后重试。'
    } else {
      errorMessage += `请检查浏览器下载设置或稍后重试。错误详情：${error.message}`
    }

    ElMessage.error(errorMessage)

    return false
  }
}
