const crypto = require('crypto')
const net = require('net')
const { Pool } = require('pg')

const MATERIAL_ID_RE = /^[A-Za-z0-9]{4}$/
const MATERIAL_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const MAX_MATERIAL_ID_ATTEMPTS = 5
const TEMPORARY_MATERIAL_PATH_RE =
  /(?:^|\/)api\/video-generation(?:\/|$)|(?:^|\/)public\/temp(?:\/|$)/i

class MaterialMappingError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'MaterialMappingError'
    this.code = code
    this.status = status
  }
}

function envFirst(...keys) {
  for (const key of keys) {
    const value = process.env[key]
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim()
    }
  }
  return undefined
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback
  const normalized = String(value).trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return fallback
}

function getMaterialDbConfig() {
  const host = envFirst('FB_MATERIAL_DB_HOST', 'PG_HOST')
  const database = envFirst('FB_MATERIAL_DB_NAME', 'PG_DATABASE')
  const user = envFirst('FB_MATERIAL_DB_USER', 'PG_USER')
  const password = envFirst('FB_MATERIAL_DB_PASSWORD', 'PG_PASSWORD')

  if (!host || !database || !user || password === undefined) {
    return null
  }

  return {
    host,
    port: parsePositiveInt(envFirst('FB_MATERIAL_DB_PORT', 'PG_PORT'), 5432),
    database,
    user,
    password,
    ssl: parseBoolean(envFirst('FB_MATERIAL_DB_SSL', 'PG_SSL'), false)
      ? { rejectUnauthorized: false }
      : false,
    max: parsePositiveInt(envFirst('FB_MATERIAL_DB_POOL_MAX'), 5),
    connectionTimeoutMillis: parsePositiveInt(envFirst('FB_MATERIAL_DB_CONNECT_TIMEOUT_MS'), 5000),
    statementTimeoutMs: parsePositiveInt(envFirst('FB_MATERIAL_DB_STATEMENT_TIMEOUT_MS'), 30000),
    idleTxTimeoutMs: parsePositiveInt(envFirst('FB_MATERIAL_DB_IDLE_TX_TIMEOUT_MS'), 60000)
  }
}

let materialPool = null
let materialPoolConfigKey = null

function getConfigKey(config) {
  return [
    config.host,
    config.port,
    config.database,
    config.user,
    config.max,
    config.connectionTimeoutMillis,
    config.statementTimeoutMs,
    config.idleTxTimeoutMs,
    Boolean(config.ssl)
  ].join('|')
}

function createMaterialMappingPool(forceNew = false) {
  const config = getMaterialDbConfig()
  if (!config) {
    throw new MaterialMappingError(
      'MATERIAL_MAPPING_UNAVAILABLE',
      '素材映射数据库未配置',
      503
    )
  }

  const configKey = getConfigKey(config)
  if (!forceNew && materialPool && materialPoolConfigKey === configKey) {
    return materialPool
  }

  if (materialPool) {
    materialPool.end().catch(() => {})
  }

  materialPool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    ssl: config.ssl,
    max: config.max,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    application_name: 'ronghe-material-mapping'
  })
  materialPoolConfigKey = configKey
  materialPool.on('error', (err) => {
    console.error('❌ [materialMapping] 连接池异常:', err.message)
  })
  return materialPool
}

function shouldGenerateMaterialId(req) {
  return req?.authMode === 'integration' && req?.integrationAuth?.active === true
}

function extractPrimarySpu(spuField) {
  const text = spuField === undefined || spuField === null ? '' : String(spuField).trim()
  if (!text) return ''
  const first = text.split(',')[0]
  return first === undefined ? '' : String(first).trim()
}

function isPrivateIpv4(hostname) {
  const parts = hostname.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part))) return false
  const [first, second] = parts
  return first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
}

function isPrivateIpv6(hostname) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (normalized === '::' || normalized === '::1') return true
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true
  if (/^fe[89ab]/.test(normalized)) return true
  if (normalized.startsWith('::ffff:')) {
    const suffix = normalized.slice('::ffff:'.length)
    if (net.isIP(suffix) === 4) return isPrivateIpv4(suffix)
    const groups = suffix.split(':')
    if (
      groups.length === 2 &&
      groups.every(group => /^[0-9a-f]{1,4}$/.test(group))
    ) {
      const high = Number.parseInt(groups[0], 16)
      const low = Number.parseInt(groups[1], 16)
      const mappedIpv4 = [
        high >> 8,
        high & 0xff,
        low >> 8,
        low & 0xff
      ].join('.')
      return isPrivateIpv4(mappedIpv4)
    }
  }
  return false
}

function isInternalHostname(hostname) {
  const normalized = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local')
  ) {
    return true
  }
  const ipVersion = net.isIP(normalized)
  if (ipVersion === 4) return isPrivateIpv4(normalized)
  if (ipVersion === 6) return isPrivateIpv6(normalized)
  return !normalized.includes('.')
}

function validateMaterialUrl(materialUrl) {
  let parsed
  try {
    parsed = new URL(materialUrl)
  } catch {
    throw new MaterialMappingError(
      'MATERIAL_URL_INVALID',
      '素材链接必须是完整的 HTTP/HTTPS 地址'
    )
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new MaterialMappingError(
      'MATERIAL_URL_INVALID',
      '素材链接必须是完整的 HTTP/HTTPS 地址'
    )
  }
  let decodedPathname
  try {
    decodedPathname = decodeURIComponent(parsed.pathname)
  } catch {
    throw new MaterialMappingError('MATERIAL_URL_INVALID', '素材链接包含无效的路径编码')
  }
  if (isInternalHostname(parsed.hostname) || TEMPORARY_MATERIAL_PATH_RE.test(decodedPathname)) {
    throw new MaterialMappingError(
      'MATERIAL_URL_NOT_DURABLE',
      '素材链接不能使用本地、内网或临时下载地址'
    )
  }
}

function normalizeFinalMaterialRecord(record = {}) {
  const materialUrl = String(record['商品图片链接'] ?? '').trim()
  const primarySpu = extractPrimarySpu(record['商品SPU'])
  const creatorName = String(record['发布人'] ?? '').trim()

  if (!materialUrl) {
    throw new MaterialMappingError('MATERIAL_URL_REQUIRED', '最终广告记录缺少素材链接')
  }
  validateMaterialUrl(materialUrl)
  if (!primarySpu) {
    throw new MaterialMappingError('PRIMARY_SPU_REQUIRED', '最终广告记录缺少主投商品 SPU')
  }
  if ([...primarySpu].length > 255) {
    throw new MaterialMappingError(
      'PRIMARY_SPU_TOO_LONG',
      '主投商品 SPU 长度不能超过 255 个字符'
    )
  }
  if (!creatorName) {
    throw new MaterialMappingError('CREATOR_NAME_REQUIRED', '最终广告记录的发布人为空')
  }
  if ([...creatorName].length > 255) {
    throw new MaterialMappingError('CREATOR_NAME_TOO_LONG', '发布人长度不能超过 255 个字符')
  }

  return {
    materialUrl,
    primarySpu,
    creatorName
  }
}

function generateMaterialId(randomInt = crypto.randomInt) {
  let suffix = ''
  for (let i = 0; i < 4; i++) {
    suffix += MATERIAL_ID_ALPHABET[randomInt(MATERIAL_ID_ALPHABET.length)]
  }
  const materialId = suffix
  if (!MATERIAL_ID_RE.test(materialId)) {
    throw new MaterialMappingError('MATERIAL_ID_GENERATION_FAILED', '素材 ID 生成失败', 500)
  }
  return materialId
}

function groupRecordsForMapping(records) {
  const groups = new Map()
  for (const record of records) {
    const normalized = normalizeFinalMaterialRecord(record)
    const existing = groups.get(normalized.materialUrl)
    if (!existing) {
      groups.set(normalized.materialUrl, {
        materialUrl: normalized.materialUrl,
        primarySpu: normalized.primarySpu,
        creatorCandidates: new Set([normalized.creatorName])
      })
      continue
    }
    if (existing.primarySpu !== normalized.primarySpu) {
      throw new MaterialMappingError(
        'MATERIAL_SPU_CONFLICT',
        '同一素材链接绑定了不同的主投商品 SPU',
        409
      )
    }
    existing.creatorCandidates.add(normalized.creatorName)
  }
  return groups
}

async function lookupByUrl(client, materialUrl) {
  const result = await client.query(
    `SELECT material_url, material_id, primary_spu, creator_name
     FROM ronghe_material_spu_mapping
     WHERE material_url = $1
     LIMIT 1`,
    [materialUrl]
  )
  return result.rows[0] || null
}

async function insertMapping(client, { materialUrl, materialId, primarySpu, creatorName }) {
  const result = await client.query(
    `INSERT INTO ronghe_material_spu_mapping
      (material_url, material_id, primary_spu, creator_name)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING material_url, material_id, primary_spu, creator_name`,
    [materialUrl, materialId, primarySpu, creatorName]
  )
  return result.rows[0] || null
}

async function resolveOneMapping(client, group, options = {}) {
  const createMaterialId = options.generateMaterialId || generateMaterialId
  const existing = await lookupByUrl(client, group.materialUrl)
  if (existing) {
    if (existing.primary_spu !== group.primarySpu) {
      throw new MaterialMappingError(
        'MATERIAL_SPU_CONFLICT',
        '同一素材链接已绑定不同的主投商品 SPU',
        409
      )
    }
    return {
      materialUrl: existing.material_url,
      materialId: existing.material_id,
      primarySpu: existing.primary_spu,
      creatorName: existing.creator_name,
      reused: true
    }
  }

  if (group.creatorCandidates.size > 1) {
    throw new MaterialMappingError(
      'MATERIAL_CREATOR_CONFLICT',
      '同一尚未建映射的素材链接出现多个创建人',
      409
    )
  }

  const creatorName = [...group.creatorCandidates][0]

  for (let attempt = 0; attempt < MAX_MATERIAL_ID_ATTEMPTS; attempt++) {
    const materialId = createMaterialId()
    const inserted = await insertMapping(client, {
      materialUrl: group.materialUrl,
      materialId,
      primarySpu: group.primarySpu,
      creatorName
    })
    if (inserted) {
      return {
        materialUrl: inserted.material_url,
        materialId: inserted.material_id,
        primarySpu: inserted.primary_spu,
        creatorName: inserted.creator_name,
        reused: false
      }
    }

    const raced = await lookupByUrl(client, group.materialUrl)
    if (raced) {
      if (raced.primary_spu !== group.primarySpu) {
        throw new MaterialMappingError(
          'MATERIAL_SPU_CONFLICT',
          '同一素材链接已绑定不同的主投商品 SPU',
          409
        )
      }
      return {
        materialUrl: raced.material_url,
        materialId: raced.material_id,
        primarySpu: raced.primary_spu,
        creatorName: raced.creator_name,
        reused: true
      }
    }
  }

  throw new MaterialMappingError(
    'MATERIAL_ID_GENERATION_FAILED',
    '素材 ID 多次碰撞后仍无法插入',
    500
  )
}

function throwIfMaterialRequestAborted(signal) {
  if (signal?.aborted) {
    throw new MaterialMappingError(
      'MATERIAL_REQUEST_ABORTED',
      '表格生成请求已中断',
      499
    )
  }
}

async function resolveMaterialMappings(client, records, options = {}) {
  const groups = [...groupRecordsForMapping(records).values()]
    .sort((left, right) => {
      if (left.materialUrl < right.materialUrl) return -1
      if (left.materialUrl > right.materialUrl) return 1
      return 0
    })
  const mappings = new Map()
  let reusedCount = 0
  let createdCount = 0

  for (const group of groups) {
    throwIfMaterialRequestAborted(options.signal)
    const resolved = await resolveOneMapping(client, group, options)
    mappings.set(resolved.materialUrl, resolved)
    if (resolved.reused) reusedCount += 1
    else createdCount += 1
  }

  return {
    mappings,
    reusedCount,
    createdCount,
    total: mappings.size
  }
}

function appendMaterialIds(records, mappingResult) {
  const mappings = mappingResult?.mappings instanceof Map
    ? mappingResult.mappings
    : mappingResult

  return (Array.isArray(records) ? records : []).map((record) => {
    const materialUrl = String(record['商品图片链接'] ?? '').trim()
    const mapping = mappings.get(materialUrl)
    if (!mapping?.materialId) {
      throw new MaterialMappingError(
        'MATERIAL_MAPPING_UNAVAILABLE',
        '未找到对应的素材映射结果',
        500
      )
    }
    return {
      ...record,
      materialId: mapping.materialId
    }
  })
}

/**
 * 事务覆盖文件生成：BEGIN -> resolve -> generate files -> COMMIT
 * 由调用方在回调内完成文件生成；成功返回后事务已提交。
 */
async function runMaterialMappingTransaction(records, generateFiles, options = {}) {
  const config = options.config || getMaterialDbConfig()
  if (!config) {
    throw new MaterialMappingError(
      'MATERIAL_MAPPING_UNAVAILABLE',
      '素材映射数据库未配置',
      503
    )
  }

  let client
  let transactionStarted = false
  let releaseError
  let phase = 'connect'
  const startedAt = Date.now()

  try {
    throwIfMaterialRequestAborted(options.signal)
    const pool = options.pool || createMaterialMappingPool()
    client = await pool.connect()
    throwIfMaterialRequestAborted(options.signal)

    await client.query('BEGIN')
    transactionStarted = true
    await client.query(`SET LOCAL statement_timeout = ${config.statementTimeoutMs}`)
    await client.query(`SET LOCAL idle_in_transaction_session_timeout = ${config.idleTxTimeoutMs}`)

    phase = 'mapping'
    const mappingResult = await resolveMaterialMappings(client, records, options)
    const enriched = appendMaterialIds(records, mappingResult)
    throwIfMaterialRequestAborted(options.signal)

    phase = 'files'
    const files = await generateFiles(enriched, mappingResult)
    throwIfMaterialRequestAborted(options.signal)

    phase = 'commit'
    await client.query('COMMIT')
    transactionStarted = false
    phase = 'committed'

    return {
      records: enriched,
      mappingResult,
      files,
      durationMs: Date.now() - startedAt
    }
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        releaseError = rollbackError
      }
    }
    if (error instanceof MaterialMappingError) throw error
    if (phase === 'files') throw error
    throw new MaterialMappingError(
      'MATERIAL_MAPPING_UNAVAILABLE',
      '素材映射数据库操作失败',
      503
    )
  } finally {
    client?.release(releaseError)
  }
}

module.exports = {
  MaterialMappingError,
  getMaterialDbConfig,
  createMaterialMappingPool,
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
}
