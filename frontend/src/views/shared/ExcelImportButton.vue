<template>
  <el-button type="primary" :icon="Upload" @click="handleClick" size="small">
    导入Excel
  </el-button>
</template>

<script setup>
import { Upload } from '@element-plus/icons-vue'
import * as XLSX from 'xlsx'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAdCampaignStore } from '@/stores/adCampaign'
import { normalizeUrl } from '@/utils/urlNormalize'

const emit = defineEmits(['imported'])
const adCampaignStore = useAdCampaignStore()

const handleClick = () => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.xlsx,.xls'
  input.onchange = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      processExcelImport(file)
    }
  }
  input.click()
}

// ========== Excel 解析 ==========
const parseExcelFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = e.target?.result
        const workbook = XLSX.read(data, { type: 'binary' })
        const sheetName = workbook.SheetNames[0]
        const worksheet = workbook.Sheets[sheetName]
        const jsonData = XLSX.utils.sheet_to_json(worksheet)
        resolve(jsonData)
      } catch (error) {
        reject(new Error('Excel文件解析失败：' + error.message))
      }
    }
    reader.onerror = () => {
      reject(new Error('文件读取失败'))
    }
    reader.readAsBinaryString(file)
  })
}

const autoDetectHeaders = (firstRow) => {
  const headers = {}
  const keys = Object.keys(firstRow)

  const headerPatterns = {
    productId: ['商品ID', '商品id', '商品 Id', 'productid', 'product id'],
    productSpu: ['商品SPU', '商品spu', '商品 Spu', 'productspu', 'product spu'],
    productImage: ['商品主图', '商品主圖', '主图', '主圖', 'productmainimage', 'product main image'],
    productAttribute: ['商品属性*', '商品屬性*', '商品属性', '商品屬性', 'productattribute', 'product attribute']
  }

  keys.forEach(key => {
    const normalizedKey = String(key).trim()
    Object.keys(headerPatterns).forEach(patternKey => {
      headerPatterns[patternKey].forEach(pattern => {
        if (normalizedKey === pattern || normalizedKey.includes(pattern)) {
          headers[patternKey] = key
        }
      })
    })
  })

  return headers
}

const checkRequiredHeaders = (headers) => {
  const required = ['productId', 'productSpu', 'productImage', 'productAttribute']
  return required.filter(key => !headers[key])
}

const showImportPreviewDialog = (extractedData) => {
  return new Promise((resolve) => {
    const count = extractedData.productIds.length
    const previewText = `将导入 ${count} 条数据\n\n` +
      `商品ID: ${count} 个\n` +
      `商品SPU: ${count} 个\n` +
      `商品主图: ${count} 个\n\n` +
      `前3条数据预览：\n` +
      `1. ID: ${extractedData.productIds[0] || '-'}, SPU: ${extractedData.productSpus[0] || '-'}\n` +
      `2. ID: ${extractedData.productIds[1] || '-'}, SPU: ${extractedData.productSpus[1] || '-'}\n` +
      `3. ID: ${extractedData.productIds[2] || '-'}, SPU: ${extractedData.productSpus[2] || '-'}`

    ElMessageBox.confirm(
      previewText,
      '导入预览',
      {
        confirmButtonText: '确认导入',
        cancelButtonText: '取消',
        type: 'info'
      }
    ).then(() => {
      resolve(true)
    }).catch(() => {
      resolve(false)
    })
  })
}

const processExcelDataWithHeaders = (jsonData, headers) => {
  const filteredData = jsonData.filter(row => {
    const attrValue = String(row[headers.productAttribute] || '').trim().toUpperCase()
    return attrValue === 'M'
  })

  if (filteredData.length === 0) {
    ElMessage.warning('没有找到商品属性*为"M"的数据')
    return
  }

  const extractedData = {
    productIds: [],
    productSpus: [],
    productImages: []
  }

  filteredData.forEach(row => {
    const id = String(row[headers.productId] || '').trim()
    const spu = String(row[headers.productSpu] || '').trim()
    let image = String(row[headers.productImage] || '').trim()

    if (image.includes(',') || image.includes('，') || image.includes(';')) {
      image = image.split(/[,，;]/)[0].trim()
    }

    if (id && spu && image) {
      extractedData.productIds.push(id)
      extractedData.productSpus.push(spu)
      extractedData.productImages.push(image)
    }
  })

  if (extractedData.productIds.length !== extractedData.productSpus.length ||
      extractedData.productIds.length !== extractedData.productImages.length) {
    ElMessage.error('提取的数据行数不一致，请检查Excel文件')
    return
  }

  if (extractedData.productIds.length === 0) {
    ElMessage.warning('没有提取到有效数据')
    return
  }

  showImportPreviewDialog(extractedData).then(confirmed => {
    if (confirmed) {
      const formData = adCampaignStore.formData
      formData['商品ID'] = extractedData.productIds.join('\n')
      formData['商品SPU'] = extractedData.productSpus.join('\n')
      formData['商品图片链接'] = extractedData.productImages.join('\n')

      const normalizedImages = extractedData.productImages.map(img => normalizeUrl(img))

      adCampaignStore.buildImageToProductMapping(
        extractedData.productIds,
        extractedData.productSpus,
        normalizedImages
      )

      adCampaignStore.scanAndTagMaterials(
        extractedData.productIds,
        extractedData.productSpus,
        extractedData.productImages
      )

      adCampaignStore.syncSource = 'excel'

      ElMessage.success(`成功导入 ${extractedData.productIds.length} 条数据`)
      emit('imported', extractedData)
    }
  })
}

const processExcelImport = async (file) => {
  try {
    ElMessage.info('正在解析Excel文件...')

    const jsonData = await parseExcelFile(file)

    if (!jsonData || jsonData.length === 0) {
      ElMessage.error('Excel文件为空或格式不正确')
      return
    }

    const firstRow = jsonData[0] || {}
    const headers = autoDetectHeaders(firstRow)

    const missingHeaders = checkRequiredHeaders(headers)

    if (missingHeaders.length > 0) {
      ElMessage.warning(`无法自动识别表头：${missingHeaders.join(', ')}，请确保Excel文件包含正确的表头`)
      return
    }

    processExcelDataWithHeaders(jsonData, headers)

  } catch (error) {
    console.error('Excel导入失败:', error)
    ElMessage.error('Excel导入失败：' + error.message)
  }
}
</script>
