function normalizeMediaUploadPayload(response) {
  const status = Number(response?.status) || 200;
  const payload = response?.data || {};

  if (status >= 400 || !payload.success || !payload.data?.url) {
    const error = new Error(
      payload.message || payload.error || '图床服务上传失败'
    );
    error.statusCode = status >= 400 ? status : 502;
    error.upstreamStatus = status;
    throw error;
  }

  return {
    success: true,
    url: payload.data.url,
    key: payload.data.key,
    originalName: payload.data.originalName,
    mimeType: payload.data.mimeType,
    size: payload.data.size
  };
}

module.exports = {
  normalizeMediaUploadPayload
};
