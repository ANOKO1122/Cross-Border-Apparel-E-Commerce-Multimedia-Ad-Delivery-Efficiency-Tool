import JSZip from 'jszip'
import { validateImageUrl, getFileNameFromUrl, getUniqueFileName } from './imageUtils'
import { downloadFile } from './fileUtils'
import { getSessionRequestHeaders } from '@/services/api'

const downloadImageAsBlob = async (url, filename, retryCount = 0) => {
  const maxRetries = 2

  try {
    console.log(`开始下载图片为 Blob (尝试 ${retryCount + 1}/${maxRetries + 1}): ${url} -> ${filename}`)

    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(url)}`

    const response = await fetch(proxyUrl, {
      method: 'GET',
      headers: getSessionRequestHeaders({ 'Accept': 'image/*' })
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`HTTP ${response.status}: ${errorText || response.statusText}`)
    }

    const blob = await response.blob()
    console.log(`✅ 图片已下载为 Blob: ${filename}`)
    return { success: true, blob, filename }

  } catch (error) {
    const errorMessage = error.message || '未知错误'
    console.error(`下载失败 ${url} (尝试 ${retryCount + 1}):`, error)

    if (retryCount === 0) {
      try {
        console.log('尝试通过浏览器直接下载图片为 Blob...')
        const directResponse = await fetch(url, {
          method: 'GET',
          mode: 'cors',
          cache: 'no-cache'
        })
        if (directResponse.ok) {
          const blob = await directResponse.blob()
          console.log(`✅ 图片已通过浏览器直接下载为 Blob: ${filename}`)
          return { success: true, blob, filename }
        }
      } catch (corsError) {
        console.warn('CORS请求失败:', corsError.message)
      }
    }

    if (retryCount < maxRetries) {
      console.log(`重试下载: ${url}`)
      await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)))
      return downloadImageAsBlob(url, filename, retryCount + 1)
    }

    return { success: false, filename, error: errorMessage }
  }
}

const downloadImageToLocal = async (url, filename, retryCount = 0) => {
  const maxRetries = 2

  try {
    console.log(`开始下载图片到本地 (尝试 ${retryCount + 1}/${maxRetries + 1}): ${url} -> ${filename}`)

    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(url)}`

    const response = await fetch(proxyUrl, {
      method: 'GET',
      headers: getSessionRequestHeaders({ 'Accept': 'image/*' })
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`HTTP ${response.status}: ${errorText || response.statusText}`)
    }

    const blob = await response.blob()
    downloadFile(blob, filename)
    console.log(`✅ 图片已下载到本地: ${filename}`)
    return { success: true, filename }

  } catch (error) {
    const errorMessage = error.message || '未知错误'
    const isDNSError = errorMessage.includes('ENOTFOUND') || errorMessage.includes('DNS') || errorMessage.includes('getaddrinfo')
    console.error(`下载失败 ${url} (尝试 ${retryCount + 1}):`, error)

    if (isDNSError && retryCount === 0) {
      console.warn('⚠️ DNS解析失败，服务器可能无法访问外网。尝试直接下载...')
    }

    if (retryCount === 0) {
      try {
        console.log('尝试通过浏览器直接下载图片...')
        try {
          const directResponse = await fetch(url, { method: 'GET', mode: 'cors', cache: 'no-cache' })
          if (directResponse.ok) {
            const blob = await directResponse.blob()
            downloadFile(blob, filename)
            console.log(`✅ 图片已通过浏览器直接下载: ${filename}`)
            return { success: true, filename }
          }
        } catch (corsError) {
          console.warn('CORS请求失败，尝试备用方法:', corsError.message)
        }

        console.log('CORS受限，使用备用下载方法...')
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)

        await new Promise(resolve => setTimeout(resolve, 100))
        console.log(`✅ 已触发图片下载: ${filename}`)
        return { success: true, filename, note: '可能需要手动保存' }
      } catch (directError) {
        console.warn('直接下载也失败:', directError)
      }
    }

    if (retryCount < maxRetries) {
      console.log(`重试下载: ${url}`)
      await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)))
      return downloadImageToLocal(url, filename, retryCount + 1)
    }

    let friendlyError = errorMessage
    if (isDNSError) {
      friendlyError = `DNS解析失败: 服务器无法解析图片域名。图片已通过浏览器直接下载。`
    }
    return { success: false, filename, error: friendlyError }
  }
}

const downloadImage = async (url, filename, retryCount = 0) => {
  const maxRetries = 2

  try {
    console.log(`开始下载图片到服务端 (尝试 ${retryCount + 1}/${maxRetries + 1}): ${url} -> ${filename}`)

    const downloadResponse = await fetch('/api/video-generation/api/download-image', {
      method: 'POST',
      headers: getSessionRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ url: url })
    })

    if (!downloadResponse.ok) {
      const errorData = await downloadResponse.json().catch(() => ({}))
      console.error('图片下载错误详情:', JSON.stringify(errorData, null, 2))
      let errorMessage = `HTTP ${downloadResponse.status} 错误`
      if (errorData.code) {
        if (errorData.code === 'ECONNREFUSED') errorMessage = '无法连接到视频服务，请确保视频服务正在运行 (端口 9000)'
        else if (errorData.code === 'ETIMEDOUT') errorMessage = '连接视频服务超时，请检查网络连接'
        else errorMessage = `连接错误: ${errorData.code}`
      } else if (errorData.error && errorData.error !== 'Error' && typeof errorData.error === 'string') {
        errorMessage = errorData.error
      } else if (errorData.message && errorData.message !== 'Error' && typeof errorData.message === 'string') {
        errorMessage = errorData.message
      }
      const serviceInfo = errorData.service ? ` (服务: ${errorData.service})` : ''
      const codeInfo = errorData.code && errorData.code !== 'ECONNREFUSED' && errorData.code !== 'ETIMEDOUT' ? ` (错误代码: ${errorData.code})` : ''
      throw new Error(`下载请求失败: ${errorMessage}${serviceInfo}${codeInfo}`)
    }

    const result = await downloadResponse.json()
    if (!result.success) throw new Error(result.message || '下载失败')

    console.log(`图片下载成功: ${filename} (服务端文件名: ${result.filename})`)
    return { success: true, filename, serverFilename: result.filename }

  } catch (error) {
    console.error(`下载失败 ${url} (尝试 ${retryCount + 1}):`, error)
    if (retryCount < maxRetries) {
      console.log(`重试下载: ${url}`)
      await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)))
      return downloadImage(url, filename, retryCount + 1)
    }
    return { success: false, filename, error: error.message }
  }
}

/**
 * 更新进度显示
 * @param {string} message - HTML 进度消息
 */
const updateProgress = (message) => {
  const downloader = document.getElementById('imageDownloader')
  const progress = document.getElementById('downloadProgress')
  if (downloader) downloader.style.display = 'block'
  if (progress) progress.innerHTML = message
}

const hideProgress = (delay = 3000) => {
  setTimeout(() => {
    const downloader = document.getElementById('imageDownloader')
    if (downloader) downloader.style.display = 'none'
  }, delay)
}

/**
 * 下载所有图片并打包为 ZIP 文件
 * @param {string[]} imageLinks - 图片链接数组
 * @returns {Promise<Object>} 下载结果
 */
export const downloadImagesAsZip = async (imageLinks) => {
  if (!imageLinks || imageLinks.length === 0) {
    return { success: true, downloaded: 0, failed: 0 }
  }

  updateProgress('正在准备下载图片并打包为 ZIP...')

  const validLinks = []
  const invalidLinks = []

  console.log(`开始校验 ${imageLinks.length} 个图片链接...`)
  imageLinks.forEach((link, index) => {
    const trimmedLink = link.trim()
    if (trimmedLink && validateImageUrl(trimmedLink)) {
      validLinks.push(trimmedLink)
    } else if (trimmedLink) {
      invalidLinks.push(trimmedLink)
    }
  })

  if (invalidLinks.length > 0) {
    console.warn('以下链接格式不正确，将被跳过:', invalidLinks)
    updateProgress(`发现 ${invalidLinks.length} 个无效链接，将跳过这些链接`)
    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  if (validLinks.length === 0) {
    updateProgress('没有有效的图片链接')
    hideProgress()
    return { success: false, downloaded: 0, failed: 0, message: '没有有效的图片链接' }
  }

  updateProgress(`开始下载 ${validLinks.length} 张图片...`)

  const usedNames = new Set()
  const images = []
  const failed = []

  for (let index = 0; index < validLinks.length; index++) {
    const url = validLinks[index]
    updateProgress(`正在下载图片 ${index + 1}/${validLinks.length}...`)

    const originalFilename = getFileNameFromUrl(url)
    const uniqueFilename = getUniqueFileName(originalFilename, usedNames, index)

    const result = await downloadImageAsBlob(url, uniqueFilename)

    if (result.success && result.blob) {
      images.push({ blob: result.blob, filename: result.filename })
      usedNames.add(result.filename)
    } else {
      failed.push({ url, filename: uniqueFilename, error: result.error || '下载失败' })
    }

    if (index < validLinks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 300))
    }
  }

  if (images.length === 0) {
    updateProgress(`❌ 所有图片下载失败，无法生成 ZIP 文件`)
    hideProgress()
    return { success: false, downloaded: 0, failed: failed.length, validLinks: validLinks.length, failedDetails: failed }
  }

  updateProgress(`正在打包 ${images.length} 张图片为 ZIP 文件...`)

  try {
    const zip = new JSZip()
    images.forEach((image, index) => { zip.file(image.filename, image.blob) })

    if (failed.length > 0) {
      const failedList = failed.map((f, idx) =>
        `${idx + 1}. ${f.filename}\n   链接: ${f.url}\n   错误: ${f.error}`
      ).join('\n\n')
      zip.file('下载失败列表.txt', `以下图片下载失败：\n\n${failedList}`)
    }

    updateProgress(`正在生成 ZIP 文件...`)
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })

    const now = new Date()
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19).replace('T', '_')
    const zipFilename = `商品图片_${timestamp}.zip`

    updateProgress(`ZIP 文件已生成，开始下载...`)
    downloadFile(zipBlob, zipFilename)

    let successMessage = `✅ ZIP 文件已生成并开始下载！<br>`
    successMessage += `<small>包含 ${images.length} 张图片</small>`
    if (failed.length > 0) {
      successMessage += `<br><small>⚠️ ${failed.length} 张图片下载失败（失败列表已包含在 ZIP 中）</small>`
    }
    successMessage += `<br><small>文件名: ${zipFilename}</small>`
    updateProgress(successMessage)

    hideProgress(5000)

    return { success: true, downloaded: images.length, failed: failed.length, validLinks: validLinks.length, zipFilename, zipSize: zipBlob.size, failedDetails: failed }
  } catch (error) {
    console.error('ZIP 打包失败:', error)
    updateProgress(`❌ ZIP 打包失败: ${error.message}`)
    hideProgress(5000)
    return { success: false, downloaded: images.length, failed: failed.length + 1, validLinks: validLinks.length, error: error.message, failedDetails: failed }
  }
}

/**
 * 批量下载图片到本地（委托到 ZIP 打包）
 */
export const downloadAllImagesToLocal = async (imageLinks) => {
  return await downloadImagesAsZip(imageLinks)
}

/**
 * 批量下载图片到服务端（用于视频服务同步）
 * @param {string[]} imageLinks - 图片链接数组
 * @returns {Promise<Object>} 下载结果
 */
export const downloadAllImages = async (imageLinks) => {
  if (!imageLinks || imageLinks.length === 0) {
    return { success: true, downloaded: 0, failed: 0 }
  }

  updateProgress('正在准备下载图片...')

  const validLinks = []
  const invalidLinks = []

  imageLinks.forEach((link) => {
    const trimmedLink = link.trim()
    if (trimmedLink && validateImageUrl(trimmedLink)) {
      validLinks.push(trimmedLink)
    } else if (trimmedLink) {
      invalidLinks.push(trimmedLink)
    }
  })

  if (invalidLinks.length > 0) {
    console.warn('以下链接格式不正确，将被跳过:', invalidLinks)
    updateProgress(`发现 ${invalidLinks.length} 个无效链接，将跳过这些链接`)
  }

  if (validLinks.length === 0) {
    updateProgress('没有有效的图片链接')
    hideProgress()
    return { success: false, downloaded: 0, failed: 0, message: '没有有效的图片链接' }
  }

  updateProgress(`开始下载 ${validLinks.length} 张图片...`)

  const usedNames = new Set()
  const results = []

  for (let index = 0; index < validLinks.length; index++) {
    const url = validLinks[index]
    updateProgress(`正在下载图片 ${index + 1}/${validLinks.length}...`)

    const originalFilename = getFileNameFromUrl(url)
    const uniqueFilename = getUniqueFileName(originalFilename, usedNames, index)

    const result = await downloadImage(url, uniqueFilename)
    results.push(result)

    if (index < validLinks.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 450))
    }
  }

  try {
    const successful = results.filter(r => r.success)
    const failed = results.filter(r => !r.success)

    let resultMessage = `下载完成！成功: ${successful.length} 张，失败: ${failed.length} 张`
    if (failed.length > 0) {
      resultMessage += `<br><small>⚠️ 部分图片下载失败，请检查浏览器下载设置或手动保存。</small>`
    } else if (successful.length > 0) {
      resultMessage += `<br><small>✅ 所有图片已开始下载，请检查浏览器的下载文件夹</small>`
    }
    updateProgress(resultMessage)
    hideProgress(5000)

    return { success: true, downloaded: successful.length, failed: failed.length, totalLinks: imageLinks.length, validLinks: validLinks.length, failedDetails: failed }
  } catch (error) {
    console.error('批量下载出错:', error)
    updateProgress('下载过程中出现错误')
    hideProgress()
    return { success: false, downloaded: 0, failed: validLinks.length, error: error.message }
  }
}
