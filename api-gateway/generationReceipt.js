const crypto = require('crypto')

function getReceiptSecret() {
  const secret = process.env.RONGHE_RECEIPT_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('RONGHE_RECEIPT_SECRET 必须配置为至少 32 个字符')
  }
  return secret
}

function signGenerationReceipt(context) {
  if (!context.sid || !context.sub || !context.testProductId) {
    throw new Error('生成回执缺少 sid、sub 或 testProductId')
  }
  if (!context.artifactHashes?.abo || !context.artifactHashes?.urlRedirect) {
    throw new Error('生成回执必须绑定 ABO 和 URL CSV 两份产物')
  }

  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload = {
    iss: 'ronghe-platform',
    aud: 'fb-auto-analytics',
    sid: context.sid,
    sub: context.sub,
    testProductId: context.testProductId,
    artifacts: ['abo', 'urlRedirect'],
    artifactHashes: context.artifactHashes,
    payloadHash: context.payloadHash,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + 5 * 60,
    generatedAt: new Date(now * 1000).toISOString()
  }

  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url')
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = crypto
    .createHmac('sha256', getReceiptSecret())
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url')
  return `${encodedHeader}.${encodedPayload}.${signature}`
}

function assertReceiptConfig() {
  const receiptSecret = getReceiptSecret()
  const resourceSecret = process.env.RONGHE_RESOURCE_COOKIE_SECRET
  if (receiptSecret === process.env.RONGHE_INTEGRATION_SECRET || receiptSecret === resourceSecret) {
    throw new Error('生成回执必须使用独立签名密钥')
  }
}

module.exports = { assertReceiptConfig, signGenerationReceipt }
