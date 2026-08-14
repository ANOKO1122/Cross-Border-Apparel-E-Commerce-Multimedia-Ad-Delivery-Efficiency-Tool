const assert = require('node:assert/strict');
const test = require('node:test');

const { normalizeMediaUploadPayload } = require('./mediaUpload');

test('normalizes a successful media upload response', () => {
  const result = normalizeMediaUploadPayload({
    status: 200,
    data: {
      success: true,
      data: {
        url: 'https://cdn.example/videos/result.mp4',
        key: 'videos/result.mp4',
        originalName: 'result.mp4',
        mimeType: 'video/mp4',
        size: 1234
      }
    }
  });

  assert.deepEqual(result, {
    success: true,
    url: 'https://cdn.example/videos/result.mp4',
    key: 'videos/result.mp4',
    originalName: 'result.mp4',
    mimeType: 'video/mp4',
    size: 1234
  });
});

test('rejects a downstream response without a durable URL', () => {
  assert.throws(
    () => normalizeMediaUploadPayload({
      status: 200,
      data: {
        success: true,
        data: {}
      }
    }),
    (error) => error.statusCode === 502 &&
      error.message === '图床服务上传失败'
  );
});

test('preserves downstream upload failures', () => {
  assert.throws(
    () => normalizeMediaUploadPayload({
      status: 503,
      data: {
        success: false,
        message: 'OSS unavailable'
      }
    }),
    (error) => error.statusCode === 503 &&
      error.upstreamStatus === 503 &&
      error.message === 'OSS unavailable'
  );
});
