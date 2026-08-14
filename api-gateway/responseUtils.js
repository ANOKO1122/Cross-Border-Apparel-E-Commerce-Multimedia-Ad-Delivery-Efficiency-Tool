function stringifyResponseData(data) {
  if (typeof data === 'string') {
    return data;
  }

  try {
    return JSON.stringify(data);
  } catch (error) {
    return String(data);
  }
}

function buildVideoProxyJsonPayload({ status, contentType, data }) {
  const body = stringifyResponseData(data).replace(/\s+/g, ' ').trim();

  return {
    success: false,
    message: `视频服务返回非 JSON 响应，HTTP ${status}`,
    error: body.slice(0, 300),
    service: 'video-generation',
    contentType: contentType || 'unknown'
  };
}

module.exports = {
  buildVideoProxyJsonPayload
};
