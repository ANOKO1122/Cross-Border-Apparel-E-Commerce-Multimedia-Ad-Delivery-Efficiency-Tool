/**
 * 防抖工具函数
 *
 * 技术原理：
 * 1. 防抖（Debounce）是一种性能优化技术
 * 2. 当事件频繁触发时，只在停止触发后的一段时间内执行一次
 * 3. 例如：用户快速输入时，不会每次都触发 watch，而是等用户停止输入 300ms 后再触发
 *
 * 实现原理：
 * - 使用 setTimeout 延迟执行
 * - 每次调用时，清除之前的定时器
 * - 只有最后一次调用会在延迟后执行
 *
 * @param {Function} func - 要防抖的函数
 * @param {number} delay - 延迟时间（毫秒），默认 300ms
 * @returns {Function} 防抖后的函数
 */
export const debounce = (func, delay = 300) => {
  let timeoutId = null

  return function (...args) {
    clearTimeout(timeoutId)

    timeoutId = setTimeout(() => {
      func.apply(this, args)
    }, delay)
  }
}
