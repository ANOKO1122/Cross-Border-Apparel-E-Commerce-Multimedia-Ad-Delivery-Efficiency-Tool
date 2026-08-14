/**
 * 格式化数据以匹配后端期望的格式
 * @param {Object} data - 表单数据对象
 * @param {Object} options - silent 为 true 时不输出调试日志
 * @returns {Object} 格式化后的数据
 */
export const formatDataForBackend = (data, options = {}) => {
  const formattedData = { ...data }

  if (typeof formattedData['最小年龄'] === 'number') {
    formattedData['最小年龄'] = formattedData['最小年龄'].toString()
  }
  if (typeof formattedData['最大年龄'] === 'number') {
    formattedData['最大年龄'] = formattedData['最大年龄'].toString()
  }
  if (typeof formattedData['建议受众-最小年龄'] === 'number') {
    formattedData['建议受众-最小年龄'] = formattedData['建议受众-最小年龄'].toString()
  }
  if (typeof formattedData['建议受众-最大年龄'] === 'number') {
    formattedData['建议受众-最大年龄'] = formattedData['建议受众-最大年龄'].toString()
  }

  if (Array.isArray(formattedData['投放国家'])) {
    formattedData['投放国家'] = formattedData['投放国家'].join(',')
  }

  if (Array.isArray(formattedData['排除国家'])) {
    formattedData['排除国家'] = formattedData['排除国家'].join(',')
  }

  if (Array.isArray(formattedData['投放区域'])) {
    formattedData['投放区域'] = formattedData['投放区域'].join(',')
  }

  if (formattedData['像素'] && formattedData['像素'].trim()) {
    const pixelValue = formattedData['像素'].trim()
    if (!pixelValue.startsWith('tp:')) {
      formattedData['像素'] = 'tp:' + pixelValue
    }
  }

  if (formattedData['进阶赋能型受众'] === '关闭') {
    if (formattedData['最小年龄']) {
      formattedData['建议受众-最小年龄'] = formattedData['最小年龄']
      if (!options.silent) console.log('前端 - 映射最小年龄:', formattedData['最小年龄'], '->', formattedData['建议受众-最小年龄'])
      delete formattedData['最小年龄']
    }
    if (formattedData['最大年龄']) {
      formattedData['建议受众-最大年龄'] = formattedData['最大年龄']
      if (!options.silent) console.log('前端 - 映射最大年龄:', formattedData['最大年龄'], '->', formattedData['建议受众-最大年龄'])
      delete formattedData['最大年龄']
    }
    delete formattedData['控制选项-年龄下限']
  }

  if (!options.silent) console.log('格式化后的数据:', JSON.stringify(formattedData, null, 2))
  return formattedData
}
