import * as XLSX from 'xlsx'

/**
 * 解析 Excel 文件
 * @param {File} file - Excel 文件对象
 * @returns {Promise<Array>} JSON 数据数组
 */
export const parseExcelFile = (file) => {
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

/**
 * 自动识别表头
 * @param {Object} firstRow - Excel 第一行数据（表头行）
 * @returns {Object} 识别到的表头映射
 */
export const autoDetectHeaders = (firstRow) => {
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

/**
 * 检查必需表头是否存在
 * @param {Object} headers - 识别到的表头映射
 * @returns {Array} 缺失的表头数组
 */
export const checkRequiredHeaders = (headers) => {
  const required = ['productId', 'productSpu', 'productImage', 'productAttribute']
  return required.filter(key => !headers[key])
}
