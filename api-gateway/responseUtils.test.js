const test = require('node:test');
const assert = require('node:assert/strict');
const { buildVideoProxyJsonPayload } = require('./responseUtils');

test('buildVideoProxyJsonPayload wraps non-json video service responses', () => {
  const payload = buildVideoProxyJsonPayload({
    status: 504,
    contentType: 'text/html',
    data: '<html><h1>Gateway Time-out</h1></html>'
  });

  assert.equal(payload.success, false);
  assert.equal(payload.service, 'video-generation');
  assert.match(payload.message, /视频服务返回非 JSON 响应，HTTP 504/);
  assert.match(payload.error, /Gateway Time-out/);
});
