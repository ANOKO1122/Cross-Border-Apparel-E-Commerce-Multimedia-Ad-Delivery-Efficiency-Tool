export async function parseJsonResponse(response, actionLabel = '请求') {
  const contentType = response.headers.get('content-type') || ''

  if (!contentType.includes('application/json')) {
    const text = await response.text()
    const summary = text.replace(/\s+/g, ' ').trim().slice(0, 120)
    throw new Error(`${actionLabel}失败：服务器返回非 JSON 响应，HTTP ${response.status}: ${summary}`)
  }

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.message || data.error || `${actionLabel}失败，HTTP ${response.status}`)
  }

  return data
}
