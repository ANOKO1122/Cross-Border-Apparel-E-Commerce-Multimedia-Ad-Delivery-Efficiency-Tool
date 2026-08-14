const crypto = require('crypto')

const STANDALONE_SID_RE = /^sid_[A-Za-z0-9_-]{3,128}$/
const INTEGRATION_SID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const RESOURCE_COOKIE_NAME = 'rh_resource'

function encodeSegment(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function verifySignature(encodedHeader, encodedPayload, signature, secret) {
  if (!/^[A-Za-z0-9_-]+$/.test(signature)) return false
  const supplied = Buffer.from(signature, 'base64url')
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest()
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)
}

function parseAndVerifyJWT(token, secret) {
  if (!secret || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return null

  try {
    const [encodedHeader, encodedPayload, signature] = parts
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'))
    const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null
    if (!verifySignature(encodedHeader, encodedPayload, signature, secret)) return null
    return claims
  } catch {
    return null
  }
}

function verifyHMACJWT(token) {
  const claims = parseAndVerifyJWT(token, process.env.RONGHE_INTEGRATION_SECRET)
  if (!claims) return null

  const now = Math.floor(Date.now() / 1000)
  if (claims.iss !== 'fb-auto-analytics' || claims.aud !== 'ronghe-platform') return null
  if (typeof claims.sub !== 'string' || !claims.sub.trim()) return null
  if (!INTEGRATION_SID_RE.test(claims.sid || '')) return null
  if (!['general', 'test-new'].includes(claims.entryType)) return null
  if (claims.entryType === 'test-new' && (!Number.isInteger(claims.testProductId) || claims.testProductId <= 0)) return null
  if (!Array.isArray(claims.scopes) || claims.scopes.some(scope => typeof scope !== 'string')) return null
  if (claims.entryType !== 'test-new' && claims.scopes.includes('test:complete')) return null
  if (typeof claims.jti !== 'string' || !claims.jti.trim()) return null
  if (!Number.isInteger(claims.exp) || claims.exp <= now - 30) return null
  if (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now + 30)) return null
  return claims
}

function getBearerToken(req) {
  const header = req.headers.authorization
  if (!header) return null
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header)
  return match ? match[1] : ''
}

function getStandaloneSid(req) {
  const sid = req.headers['x-session-id'] || req.query?.sid || ''
  return typeof sid === 'string' && STANDALONE_SID_RE.test(sid) ? sid : null
}

function respondAuthError(res, status, code, error) {
  return res.status(status).json({ success: false, code, error })
}

function integrationAuth(options = {}) {
  const { requiredScope, allowStandalone = true } = options

  return (req, res, next) => {
    const bearerToken = getBearerToken(req)
    if (bearerToken === null) {
      if (!allowStandalone) {
        return respondAuthError(res, 401, 'INTEGRATION_TOKEN_REQUIRED', '需要 FB 集成令牌')
      }
      const sid = getStandaloneSid(req)
      if (!sid) {
        return respondAuthError(res, 401, 'VALID_STANDALONE_SESSION_REQUIRED', '缺少合法的独立模式会话')
      }
      req.authMode = 'standalone'
      req.authSessionId = sid
      req.authScopes = []
      return next()
    }

    if (!bearerToken) {
      return respondAuthError(res, 401, 'INVALID_AUTHORIZATION_HEADER', 'Authorization 必须使用 Bearer 令牌')
    }

    const claims = verifyHMACJWT(bearerToken)
    if (!claims) {
      return respondAuthError(res, 401, 'INVALID_INTEGRATION_TOKEN', '集成令牌无效或已过期')
    }
    if (requiredScope && !claims.scopes.includes(requiredScope)) {
      return respondAuthError(res, 403, 'INSUFFICIENT_SCOPE', `缺少所需 scope: ${requiredScope}`)
    }

    const requestSid = req.headers['x-session-id']
    if (typeof requestSid !== 'string' || requestSid !== claims.sid) {
      return respondAuthError(res, 403, 'SESSION_MISMATCH', '请求会话必须与集成令牌 sid 一致')
    }

    req.integrationAuth = {
      active: true,
      claims,
      userId: claims.sub,
      sessionId: claims.sid,
      testProductId: claims.testProductId
    }
    req.authMode = 'integration'
    req.authSessionId = claims.sid
    req.authScopes = claims.scopes
    next()
  }
}

function signResourceToken(claims) {
  const secret = process.env.RONGHE_RESOURCE_COOKIE_SECRET
  if (!secret || secret.length < 32) throw new Error('RONGHE_RESOURCE_COOKIE_SECRET 必须至少 32 个字符')
  const now = Math.floor(Date.now() / 1000)
  const payload = {
    iss: 'ronghe-platform',
    aud: 'ronghe-resource',
    sub: claims.sub,
    sid: claims.sid,
    scopes: ['media:read'],
    jti: crypto.randomUUID(),
    iat: now,
    exp: Math.min(claims.exp, now + 10 * 60)
  }
  const encodedHeader = encodeSegment({ alg: 'HS256', typ: 'JWT' })
  const encodedPayload = encodeSegment(payload)
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url')
  return { token: `${encodedHeader}.${encodedPayload}.${signature}`, claims: payload }
}

function parseCookies(req) {
  return String(req.headers.cookie || '').split(';').reduce((cookies, part) => {
    const separator = part.indexOf('=')
    if (separator > 0) {
      cookies[part.slice(0, separator).trim()] = decodeURIComponent(part.slice(separator + 1).trim())
    }
    return cookies
  }, {})
}

function verifyResourceToken(token) {
  const claims = parseAndVerifyJWT(token, process.env.RONGHE_RESOURCE_COOKIE_SECRET)
  if (!claims) return null
  const now = Math.floor(Date.now() / 1000)
  if (claims.iss !== 'ronghe-platform' || claims.aud !== 'ronghe-resource') return null
  if (!INTEGRATION_SID_RE.test(claims.sid || '')) return null
  if (!Array.isArray(claims.scopes) || !claims.scopes.includes('media:read')) return null
  if (!Number.isInteger(claims.exp) || claims.exp <= now) return null
  return claims
}

function resourceAuth(options = {}) {
  const { getPathSid = () => null } = options
  return (req, res, next) => {
    const pathSid = getPathSid(req)
    const standaloneSid = getStandaloneSid(req) || (STANDALONE_SID_RE.test(pathSid || '') ? pathSid : null)
    if (standaloneSid) {
      if (pathSid && pathSid !== standaloneSid) {
        return respondAuthError(res, 403, 'SESSION_MISMATCH', '资源路径与独立模式会话不一致')
      }
      req.authMode = 'standalone'
      req.authSessionId = standaloneSid
      return next()
    }

    const token = parseCookies(req)[RESOURCE_COOKIE_NAME]
    const claims = verifyResourceToken(token)
    if (!claims) {
      return respondAuthError(res, 401, 'RESOURCE_AUTH_REQUIRED', '资源访问会话无效或已过期')
    }
    if (pathSid && pathSid !== claims.sid) {
      return respondAuthError(res, 403, 'SESSION_MISMATCH', '资源路径与认证会话不一致')
    }
    if (req.query?.sid && req.query.sid !== claims.sid) {
      return respondAuthError(res, 403, 'SESSION_MISMATCH', '资源查询会话与认证会话不一致')
    }
    req.authMode = 'resource-cookie'
    req.authSessionId = claims.sid
    req.authScopes = claims.scopes
    next()
  }
}

function assertIntegrationConfig() {
  const fbSecret = process.env.RONGHE_INTEGRATION_SECRET
  const resourceSecret = process.env.RONGHE_RESOURCE_COOKIE_SECRET
  if (!fbSecret || fbSecret.length < 32) {
    throw new Error('RONGHE_INTEGRATION_SECRET 必须配置为至少 32 个字符')
  }
  if (!resourceSecret || resourceSecret.length < 32) {
    throw new Error('RONGHE_RESOURCE_COOKIE_SECRET 必须配置为至少 32 个字符')
  }
  if (fbSecret === resourceSecret) {
    throw new Error('集成令牌和资源 Cookie 必须使用不同密钥')
  }
}

module.exports = {
  RESOURCE_COOKIE_NAME,
  STANDALONE_SID_RE,
  assertIntegrationConfig,
  integrationAuth,
  resourceAuth,
  signResourceToken,
  verifyHMACJWT,
  verifyResourceToken
}
