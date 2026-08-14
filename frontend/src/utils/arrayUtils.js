/**
 * 按 N 个一组分组
 * @param {Array} items - 要分组的数组
 * @param {number} n - 每组元素个数
 * @returns {Array<Array>} 分组后的二维数组
 */
export const groupByN = (items, n) => {
  const groups = []
  for (let i = 0; i < items.length; i += n) {
    groups.push(items.slice(i, i + n))
  }
  return groups
}

/** 每份表格最大行数 */
export const MAX_ROWS_PER_TABLE = 10

/**
 * 将数组按指定大小拆分成多个批次
 * @param {Array} array - 要拆分的数组
 * @param {number} batchSize - 每批大小
 * @returns {Array<Array>} 批次数组
 */
export const splitIntoBatches = (array, batchSize) => {
  const batches = []
  for (let i = 0; i < array.length; i += batchSize) {
    batches.push(array.slice(i, i + batchSize))
  }
  return batches
}
