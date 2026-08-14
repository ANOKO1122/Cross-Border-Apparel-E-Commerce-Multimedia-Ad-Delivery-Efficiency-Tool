const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const test = require('node:test')

const {
  assertLegacySingleFileRouteAllowed,
  createGenerationDetailLogger,
  createRequestAbortTracker,
  handlePreparedRowError
} = require('./batchGenerationPolicy')

test('handlePreparedRowError preserves standalone tolerance and fails strict integration batches', () => {
  const cause = new Error('product id allocation failed')
  assert.doesNotThrow(() => handlePreparedRowError(cause, 1, { strict: false }))
  assert.throws(
    () => handlePreparedRowError(cause, 1, { strict: true }),
    (error) => error.message === '处理第2行数据时出错: product id allocation failed' &&
      error.cause === cause
  )
})

test('assertLegacySingleFileRouteAllowed rejects only authenticated integration requests', () => {
  assert.doesNotThrow(() => assertLegacySingleFileRouteAllowed({ authMode: 'standalone' }))
  assert.throws(
    () => assertLegacySingleFileRouteAllowed({
      authMode: 'integration',
      integrationAuth: { active: true }
    }),
    (error) => error.code === 'MATERIAL_BATCH_ENDPOINT_REQUIRED' &&
      error.status === 409
  )
})

test('createGenerationDetailLogger suppresses integration record details', () => {
  const entries = []
  const logger = (...args) => entries.push(args)

  createGenerationDetailLogger(true, logger)('secret material url')
  assert.deepEqual(entries, [])

  createGenerationDetailLogger(false, logger)('standalone detail')
  assert.deepEqual(entries, [['standalone detail']])
})

test('ABO media detection receives the integration redaction options', () => {
  const source = fs.readFileSync(require.resolve('./server'), 'utf8')
  assert.match(
    source,
    /const batchLinkType = determineBatchLinkType\(\s*parsedLinks,\s*options\s*\)/
  )
})

test('createRequestAbortTracker aborts on unfinished response close and cleans listeners', () => {
  const req = new EventEmitter()
  const res = new EventEmitter()
  res.writableEnded = false
  const tracker = createRequestAbortTracker(req, res)

  res.emit('close')
  assert.equal(tracker.signal.aborted, true)
  tracker.cleanup()
  assert.equal(req.listenerCount('aborted'), 0)
  assert.equal(res.listenerCount('close'), 0)
})

test('createRequestAbortTracker ignores close after a completed response', () => {
  const req = new EventEmitter()
  const res = new EventEmitter()
  res.writableEnded = true
  const tracker = createRequestAbortTracker(req, res)

  res.emit('close')
  assert.equal(tracker.signal.aborted, false)
  tracker.cleanup()
})
