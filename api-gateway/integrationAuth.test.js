const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const test = require('node:test')

process.env.RONGHE_INTEGRATION_SECRET = 'f'.repeat(64)
process.env.RONGHE_RESOURCE_COOKIE_SECRET = 'r'.repeat(64)

const {
  integrationAuth,
  resourceAuth,
  signResourceToken,
  verifyHMACJWT
} = require('./integrationAuth')

function signToken(overrides = {}) {
  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    iss: 'fb-auto-analytics',
    aud: 'ronghe-platform',
    sub: 'user-1',
    sid: '550e8400-e29b-41d4-a716-446655440000',
    entryType: 'test-new',
    testProductId: 123,
    scopes: ['media:read', 'media:write', 'table:generate'],
    jti: crypto.randomUUID(),
    exp: now + 900,
    ...overrides
  })).toString('base64url')
  const signature = crypto
    .createHmac('sha256', process.env.RONGHE_INTEGRATION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url')
  return `${header}.${payload}.${signature}`
}

function runMiddleware(middleware, req) {
  return new Promise(resolve => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this },
      json(body) { resolve({ next: false, status: this.statusCode, body }) }
    }
    middleware(req, res, () => resolve({ next: true, req }))
  })
}

test('verifyHMACJWT requires exp', () => {
  assert.equal(verifyHMACJWT(signToken({ exp: undefined })), null)
})

test('standalone accepts only sid_*', async () => {
  const middleware = integrationAuth({ requiredScope: 'media:read' })
  const accepted = await runMiddleware(middleware, {
    headers: { 'x-session-id': 'sid_browser_123' },
    query: {}
  })
  assert.equal(accepted.next, true)
  assert.equal(accepted.req.authSessionId, 'sid_browser_123')

  const rejected = await runMiddleware(middleware, {
    headers: { 'x-session-id': '550e8400-e29b-41d4-a716-446655440000' },
    query: {}
  })
  assert.equal(rejected.status, 401)
})

test('integration requires token sid to equal x-session-id', async () => {
  const middleware = integrationAuth({ requiredScope: 'table:generate' })
  const result = await runMiddleware(middleware, {
    headers: {
      authorization: `Bearer ${signToken()}`,
      'x-session-id': '6ba7b810-9dad-41d1-80b4-00c04fd430c8'
    },
    query: {}
  })
  assert.equal(result.status, 403)
  assert.equal(result.body.code, 'SESSION_MISMATCH')
})

test('general token does not require testProductId', () => {
  const token = signToken({
    entryType: 'general',
    testProductId: undefined,
    scopes: ['media:read', 'media:write', 'table:generate']
  })
  const claims = verifyHMACJWT(token)
  assert.equal(claims.entryType, 'general')
  assert.equal(claims.testProductId, undefined)
})

test('general token cannot carry test completion scope', () => {
  const token = signToken({
    entryType: 'general',
    testProductId: undefined,
    scopes: ['media:read', 'table:generate', 'test:complete']
  })
  assert.equal(verifyHMACJWT(token), null)
})

test('test-new token requires testProductId', () => {
  assert.equal(verifyHMACJWT(signToken({ testProductId: undefined })), null)
})

test('resource cookie is bound to its session', async () => {
  const sid = '550e8400-e29b-41d4-a716-446655440000'
  const resource = signResourceToken({ sub: 'user-1', sid, exp: Math.floor(Date.now() / 1000) + 900 })
  const middleware = resourceAuth({ getPathSid: () => sid })
  const accepted = await runMiddleware(middleware, {
    headers: { cookie: `rh_resource=${resource.token}` },
    query: { sid },
    path: `/${sid}/image.jpg`
  })
  assert.equal(accepted.next, true)
  assert.equal(accepted.req.authSessionId, sid)
})
