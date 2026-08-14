const assert = require('node:assert/strict')
const test = require('node:test')

const {
  MaterialMappingError,
  shouldGenerateMaterialId,
  extractPrimarySpu,
  validateMaterialUrl,
  normalizeFinalMaterialRecord,
  generateMaterialId,
  groupRecordsForMapping,
  resolveMaterialMappings,
  appendMaterialIds,
  runMaterialMappingTransaction,
  MATERIAL_ID_RE
} = require('./materialMapping')

function createTransactionHarness({
  failCommit = false,
  failLookup = false,
  failRollback = false
} = {}) {
  const commands = []
  let released = false
  let releaseError
  const store = new Map()
  const client = {
    async query(sql, params = []) {
      commands.push(sql)
      if (sql === 'COMMIT' && failCommit) {
        throw new Error('secret postgres commit detail')
      }
      if (sql === 'ROLLBACK' && failRollback) {
        throw new Error('secret postgres rollback detail')
      }
      if (sql.includes('WHERE material_url = $1')) {
        if (failLookup) throw new Error('secret postgres query detail')
        const row = store.get(params[0])
        return { rows: row ? [row] : [] }
      }
      if (sql.includes('INSERT INTO ronghe_material_spu_mapping')) {
        const [materialUrl, materialId, primarySpu, creatorName] = params
        const row = {
          material_url: materialUrl,
          material_id: materialId,
          primary_spu: primarySpu,
          creator_name: creatorName
        }
        store.set(materialUrl, row)
        return { rows: [row] }
      }
      return { rows: [] }
    },
    release(error) {
      released = true
      releaseError = error
    }
  }
  return {
    commands,
    client,
    pool: { connect: async () => client },
    wasReleased: () => released,
    releaseError: () => releaseError
  }
}

const transactionRecord = {
  商品图片链接: 'https://cdn.example/material.jpg',
  商品SPU: 'spu-1',
  发布人: 'Tester'
}

const transactionOptions = (harness, extra = {}) => ({
  pool: harness.pool,
  config: { statementTimeoutMs: 30000, idleTxTimeoutMs: 60000 },
  generateMaterialId: () => 'aaaa',
  ...extra
})

test('shouldGenerateMaterialId only trusts integration auth result', () => {
  assert.equal(shouldGenerateMaterialId({ authMode: 'standalone' }), false)
  assert.equal(shouldGenerateMaterialId({
    authMode: 'integration',
    integrationAuth: { active: false }
  }), false)
  assert.equal(shouldGenerateMaterialId({
    authMode: 'integration',
    integrationAuth: { active: true }
  }), true)
})

test('extractPrimarySpu takes the first comma-separated item after trim', () => {
  assert.equal(extractPrimarySpu('cjsc-1,cjsc-2,cjsc-3'), 'cjsc-1')
  assert.equal(extractPrimarySpu('  cjsc-1 , cjsc-2 '), 'cjsc-1')
  assert.equal(extractPrimarySpu('cjsc-only'), 'cjsc-only')
  assert.equal(extractPrimarySpu('  ,cjsc-2'), '')
  assert.equal(extractPrimarySpu(''), '')
})

test('validateMaterialUrl rejects non-public or temporary material URLs', () => {
  const rejected = [
    '/api/video-generation/api/download/result.mp4',
    'ftp://cdn.example/result.mp4',
    'http://localhost:18091/api/download/result.mp4',
    'http://localhost./result.mp4',
    'http://127.0.0.1/result.mp4',
    'http://10.0.0.8/result.mp4',
    'http://172.16.0.8/result.mp4',
    'http://192.168.1.8/result.mp4',
    'http://[::1]/result.mp4',
    'http://[fc00::1]/result.mp4',
    'http://[::ffff:127.0.0.1]/result.mp4',
    'http://video-service:18091/api/download/result.mp4',
    'https://example.com/api/video-generation/api/download/result.mp4',
    'https://example.com/api/video%2Dgeneration/api/download/result.mp4'
  ]

  for (const value of rejected) {
    assert.throws(
      () => validateMaterialUrl(value),
      (error) => error instanceof MaterialMappingError &&
        ['MATERIAL_URL_INVALID', 'MATERIAL_URL_NOT_DURABLE'].includes(error.code)
    )
  }

  assert.doesNotThrow(() => validateMaterialUrl('http://cdn.example/image.jpg'))
  assert.doesNotThrow(() => validateMaterialUrl('https://cdn.example/video.mp4?version=1'))
})

test('normalizeFinalMaterialRecord validates url/spu/creator', () => {
  const ok = normalizeFinalMaterialRecord({
    商品图片链接: ' https://cdn.example/a.jpg ',
    商品SPU: 'spu-a,spu-b',
    发布人: ' Mankit '
  })
  assert.deepEqual(ok, {
    materialUrl: 'https://cdn.example/a.jpg',
    primarySpu: 'spu-a',
    creatorName: 'Mankit'
  })

  assert.throws(
    () => normalizeFinalMaterialRecord({ 商品图片链接: '', 商品SPU: 'a', 发布人: 'x' }),
    (err) => err instanceof MaterialMappingError && err.code === 'MATERIAL_URL_REQUIRED'
  )
  assert.throws(
    () => normalizeFinalMaterialRecord({ 商品图片链接: 'https://x.example', 商品SPU: ' ,b', 发布人: 'x' }),
    (err) => err instanceof MaterialMappingError && err.code === 'PRIMARY_SPU_REQUIRED'
  )
  assert.throws(
    () => normalizeFinalMaterialRecord({ 商品图片链接: 'https://x.example', 商品SPU: 'a', 发布人: '   ' }),
    (err) => err instanceof MaterialMappingError && err.code === 'CREATOR_NAME_REQUIRED'
  )
  assert.throws(
    () => normalizeFinalMaterialRecord({
      商品图片链接: 'https://x.example',
      商品SPU: 'a',
      发布人: 'x'.repeat(256)
    }),
    (err) => err instanceof MaterialMappingError && err.code === 'CREATOR_NAME_TOO_LONG'
  )
})

test('normalizeFinalMaterialRecord rejects a primary SPU longer than 255 characters', () => {
  assert.throws(
    () => normalizeFinalMaterialRecord({
      商品图片链接: 'https://cdn.example/a.jpg',
      商品SPU: 'x'.repeat(256),
      发布人: 'Tester'
    }),
    (error) => error instanceof MaterialMappingError &&
      error.code === 'PRIMARY_SPU_TOO_LONG' &&
      error.status === 400
  )
})

test('generateMaterialId uses four mixed-case alphanumeric chars', () => {
  const indexes = [0, 26, 52, 61]
  const id = generateMaterialId(() => indexes.shift())
  assert.match(id, MATERIAL_ID_RE)
  assert.equal(id, 'Aa09')
})

test('groupRecordsForMapping detects in-request SPU and creator conflicts', () => {
  const groups = groupRecordsForMapping([
    { 商品图片链接: 'https://cdn.example/a.jpg', 商品SPU: 'spu-1', 发布人: 'A' },
    { 商品图片链接: 'https://cdn.example/a.jpg', 商品SPU: 'spu-1', 发布人: 'A' }
  ])
  assert.equal(groups.size, 1)

  assert.throws(
    () => groupRecordsForMapping([
      { 商品图片链接: 'https://cdn.example/a.jpg', 商品SPU: 'spu-1', 发布人: 'A' },
      { 商品图片链接: 'https://cdn.example/a.jpg', 商品SPU: 'spu-2', 发布人: 'A' }
    ]),
    (err) => err.code === 'MATERIAL_SPU_CONFLICT'
  )

  const multiCreator = groupRecordsForMapping([
    { 商品图片链接: 'https://cdn.example/b.jpg', 商品SPU: 'spu-1', 发布人: 'A' },
    { 商品图片链接: 'https://cdn.example/b.jpg', 商品SPU: 'spu-1', 发布人: 'B' }
  ])
  assert.equal(multiCreator.get('https://cdn.example/b.jpg').creatorCandidates.size, 2)
})

test('resolveMaterialMappings reuses existing rows and creates missing ones', async () => {
  const store = new Map([
    ['https://cdn.example/exist.jpg', {
      material_url: 'https://cdn.example/exist.jpg',
      material_id: 'RHEXIST00001',
      primary_spu: 'spu-1',
      creator_name: 'Original'
    }]
  ])

  const client = {
    async query(sql, params = []) {
      if (sql.includes('WHERE material_url = $1')) {
        const row = store.get(params[0])
        return { rows: row ? [row] : [] }
      }
      if (sql.includes('INSERT INTO ronghe_material_spu_mapping')) {
        const [materialUrl, materialId, primarySpu, creatorName] = params
        if ([...store.values()].some(row => row.material_id === materialId || row.material_url === materialUrl)) {
          return { rows: [] }
        }
        const row = {
          material_url: materialUrl,
          material_id: materialId,
          primary_spu: primarySpu,
          creator_name: creatorName
        }
        store.set(materialUrl, row)
        return { rows: [row] }
      }
      throw new Error(`unexpected sql: ${sql}`)
    }
  }

  const result = await resolveMaterialMappings(client, [
    { 商品图片链接: 'https://cdn.example/exist.jpg', 商品SPU: 'spu-1', 发布人: 'Other' },
    { 商品图片链接: 'https://cdn.example/new.jpg', 商品SPU: 'spu-2,spu-3', 发布人: 'Mankit' }
  ])

  assert.equal(result.reusedCount, 1)
  assert.equal(result.createdCount, 1)
  assert.equal(result.mappings.get('https://cdn.example/exist.jpg').creatorName, 'Original')
  assert.match(result.mappings.get('https://cdn.example/new.jpg').materialId, MATERIAL_ID_RE)

  await assert.rejects(
    () => resolveMaterialMappings(client, [
      { 商品图片链接: 'https://cdn.example/exist.jpg', 商品SPU: 'spu-other', 发布人: 'A' }
    ]),
    (err) => err.code === 'MATERIAL_SPU_CONFLICT'
  )

  await assert.rejects(
    () => resolveMaterialMappings(client, [
      { 商品图片链接: 'https://cdn.example/conflict-creator.jpg', 商品SPU: 'spu-9', 发布人: 'A' },
      { 商品图片链接: 'https://cdn.example/conflict-creator.jpg', 商品SPU: 'spu-9', 发布人: 'B' }
    ]),
    (err) => err.code === 'MATERIAL_CREATOR_CONFLICT'
  )
})

test('resolveMaterialMappings retries a material ID-only collision', async () => {
  const ids = ['a1B2', 'c3D4']
  const rowsByUrl = new Map()
  const occupiedIds = new Set(['a1B2'])
  const client = {
    async query(sql, params = []) {
      if (sql.includes('WHERE material_url = $1')) {
        const row = rowsByUrl.get(params[0])
        return { rows: row ? [row] : [] }
      }
      if (sql.includes('INSERT INTO ronghe_material_spu_mapping')) {
        const [materialUrl, materialId, primarySpu, creatorName] = params
        if (occupiedIds.has(materialId)) return { rows: [] }
        const row = {
          material_url: materialUrl,
          material_id: materialId,
          primary_spu: primarySpu,
          creator_name: creatorName
        }
        occupiedIds.add(materialId)
        rowsByUrl.set(materialUrl, row)
        return { rows: [row] }
      }
      throw new Error(`unexpected sql: ${sql}`)
    }
  }

  const result = await resolveMaterialMappings(client, [{
    商品图片链接: 'https://cdn.example/new.jpg',
    商品SPU: 'spu-1',
    发布人: 'Tester'
  }], {
    generateMaterialId: () => ids.shift()
  })

  assert.equal(result.mappings.get('https://cdn.example/new.jpg').materialId, 'c3D4')
})

test('resolveMaterialMappings acquires URL mappings in deterministic order', async () => {
  const lookupOrder = []
  const ids = ['aAaA', 'bBbB']
  const client = {
    async query(sql, params = []) {
      if (sql.includes('WHERE material_url = $1')) {
        lookupOrder.push(params[0])
        return { rows: [] }
      }
      if (sql.includes('INSERT INTO ronghe_material_spu_mapping')) {
        return {
          rows: [{
            material_url: params[0],
            material_id: params[1],
            primary_spu: params[2],
            creator_name: params[3]
          }]
        }
      }
      throw new Error(`unexpected sql: ${sql}`)
    }
  }

  await resolveMaterialMappings(client, [
    { 商品图片链接: 'https://z.example/a.jpg', 商品SPU: 'spu-z', 发布人: 'Tester' },
    { 商品图片链接: 'https://a.example/a.jpg', 商品SPU: 'spu-a', 发布人: 'Tester' }
  ], {
    generateMaterialId: () => ids.shift()
  })

  assert.deepEqual(lookupOrder, [
    'https://a.example/a.jpg',
    'https://z.example/a.jpg'
  ])
})

test('runMaterialMappingTransaction commits only after file generation succeeds', async () => {
  const harness = createTransactionHarness()
  const outcome = await runMaterialMappingTransaction(
    [transactionRecord],
    async (records) => {
      assert.equal(records[0].materialId, 'aaaa')
      assert.equal(harness.commands.includes('COMMIT'), false)
      return { aboBuffer: Buffer.from('abo'), csvBuffer: Buffer.from('csv') }
    },
    transactionOptions(harness)
  )

  assert.equal(outcome.files.aboBuffer.toString(), 'abo')
  assert.equal(harness.commands.at(-1), 'COMMIT')
  assert.equal(harness.wasReleased(), true)
})

test('runMaterialMappingTransaction rolls back file generation failures', async () => {
  const harness = createTransactionHarness()
  await assert.rejects(
    () => runMaterialMappingTransaction(
      [transactionRecord],
      async () => {
        throw new Error('ABO failed')
      },
      transactionOptions(harness)
    ),
    /ABO failed/
  )

  assert.equal(harness.commands.includes('ROLLBACK'), true)
  assert.equal(harness.commands.includes('COMMIT'), false)
  assert.equal(harness.wasReleased(), true)
})

test('runMaterialMappingTransaction discards a client when rollback fails', async () => {
  const harness = createTransactionHarness({ failRollback: true })
  await assert.rejects(
    () => runMaterialMappingTransaction(
      [transactionRecord],
      async () => {
        throw new Error('ABO failed')
      },
      transactionOptions(harness)
    ),
    /ABO failed/
  )

  assert.equal(harness.wasReleased(), true)
  assert.equal(harness.releaseError()?.message, 'secret postgres rollback detail')
})

test('runMaterialMappingTransaction sanitizes lookup and commit failures', async () => {
  for (const failure of [{ failLookup: true }, { failCommit: true }]) {
    const harness = createTransactionHarness(failure)
    await assert.rejects(
      () => runMaterialMappingTransaction(
        [transactionRecord],
        async () => ({
          aboBuffer: Buffer.from('abo'),
          csvBuffer: Buffer.from('csv')
        }),
        transactionOptions(harness)
      ),
      (error) => error.code === 'MATERIAL_MAPPING_UNAVAILABLE' &&
        error.status === 503 &&
        error.message === '素材映射数据库操作失败'
    )
    assert.equal(harness.commands.includes('ROLLBACK'), true)
    assert.equal(harness.wasReleased(), true)
  }
})

test('runMaterialMappingTransaction rolls back when the request aborts before commit', async () => {
  const harness = createTransactionHarness()
  const controller = new AbortController()
  await assert.rejects(
    () => runMaterialMappingTransaction(
      [transactionRecord],
      async () => {
        controller.abort()
        return { aboBuffer: Buffer.from('abo'), csvBuffer: Buffer.from('csv') }
      },
      transactionOptions(harness, { signal: controller.signal })
    ),
    (error) => error.code === 'MATERIAL_REQUEST_ABORTED'
  )

  assert.equal(harness.commands.includes('ROLLBACK'), true)
  assert.equal(harness.commands.includes('COMMIT'), false)
})

test('appendMaterialIds injects materialId for every final record', () => {
  const mappings = new Map([
    ['https://cdn.example/a.jpg', { materialId: 'aaaa' }]
  ])
  const enriched = appendMaterialIds([
    { 商品图片链接: ' https://cdn.example/a.jpg ', 商品SPU: 'spu-1' },
    { 商品图片链接: 'https://cdn.example/a.jpg', 商品SPU: 'spu-1' }
  ], mappings)
  assert.equal(enriched[0].materialId, 'aaaa')
  assert.equal(enriched[1].materialId, 'aaaa')
})
