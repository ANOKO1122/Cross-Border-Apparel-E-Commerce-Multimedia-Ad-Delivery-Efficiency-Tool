const assert = require('node:assert/strict')
const test = require('node:test')

process.env.RONGHE_RECEIPT_SECRET = 'g'.repeat(64)

const { signGenerationReceipt } = require('./generationReceipt')

test('receipt binds both artifacts and expires', () => {
  const token = signGenerationReceipt({
    sid: '550e8400-e29b-41d4-a716-446655440000',
    sub: 'user-1',
    testProductId: 123,
    artifactHashes: { abo: 'a'.repeat(64), urlRedirect: 'b'.repeat(64) },
    payloadHash: 'c'.repeat(64)
  })
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  assert.deepEqual(payload.artifacts, ['abo', 'urlRedirect'])
  assert.equal(payload.artifactHashes.abo, 'a'.repeat(64))
  assert.equal(payload.artifactHashes.urlRedirect, 'b'.repeat(64))
  assert.ok(payload.exp > payload.iat)
})

test('receipt refuses a missing artifact hash', () => {
  assert.throws(() => signGenerationReceipt({
    sid: '550e8400-e29b-41d4-a716-446655440000',
    sub: 'user-1',
    testProductId: 123,
    artifactHashes: { abo: 'a'.repeat(64) },
    payloadHash: 'c'.repeat(64)
  }))
})
