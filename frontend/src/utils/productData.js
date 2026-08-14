/**
 * 处理多行输入和分隔符功能
 * @param {string} text - 输入的文本
 * @param {Object} options - silent 为 true 时不输出调试日志
 * @returns {string} 处理后的文本（换行符分隔）
 */
export const processMultiLineInput = (text, options = {}) => {
  if (!text || typeof text !== 'string') {
    return ''
  }

  if (!options.silent) console.log('processMultiLineInput 输入:', JSON.stringify(text))

  const separators = [/\s+/, ',', '，', '、']

  let result = []
  for (const separator of separators) {
    if (typeof separator === 'string') {
      if (text.includes(separator)) {
        result = text.split(separator).map(item => item.trim()).filter(item => item !== '')
        break
      }
    } else {
      if (separator.test(text)) {
        result = text.split(separator).map(item => item.trim()).filter(item => item !== '')
        break
      }
    }
  }

  if (result.length === 0) {
    result = [text.trim()]
  }

  if (!options.silent) console.log('processMultiLineInput 输出:', result)
  return result.join('\n')
}
