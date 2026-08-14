const {
  MaterialMappingError,
  shouldGenerateMaterialId
} = require('./materialMapping')

function handlePreparedRowError(error, rowIndex, options = {}) {
  if (options.strict !== true) return
  const wrapped = new Error(
    `处理第${rowIndex + 1}行数据时出错: ${error?.message || '未知错误'}`
  )
  wrapped.cause = error
  throw wrapped
}

function assertLegacySingleFileRouteAllowed(req) {
  if (!shouldGenerateMaterialId(req)) return
  throw new MaterialMappingError(
    'MATERIAL_BATCH_ENDPOINT_REQUIRED',
    'FB 集成模式必须使用双表生成接口',
    409
  )
}

function createGenerationDetailLogger(redactSensitive, logger = console.log) {
  if (redactSensitive) return () => {}
  return (...args) => logger(...args)
}

function createRequestAbortTracker(req, res) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const abortIfUnfinished = () => {
    if (!res.writableEnded) abort()
  }

  req.once('aborted', abort)
  res.once('close', abortIfUnfinished)

  return {
    signal: controller.signal,
    cleanup() {
      req.off('aborted', abort)
      res.off('close', abortIfUnfinished)
    }
  }
}

module.exports = {
  assertLegacySingleFileRouteAllowed,
  createGenerationDetailLogger,
  createRequestAbortTracker,
  handlePreparedRowError
}
