import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { getIntegratedRequestHeaders } from './api'
import { useIntegrationStore } from '@/stores/integration'
import { resetSessionId, setIntegrationSessionId } from '@/utils/session'

describe('integration request headers', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    resetSessionId()
  })

  it('standalone 仅发送 sid_*', () => {
    const headers = getIntegratedRequestHeaders({ Accept: 'application/json' })
    expect(headers['x-session-id']).toMatch(/^sid_/)
    expect(headers.Authorization).toBeUndefined()
  })

  it('integrated 发送 Bearer 和宿主 session', () => {
    const sid = '550e8400-e29b-41d4-a716-446655440000'
    const store = useIntegrationStore()
    store.applyHostInitialize({
      sessionId: sid,
      integrationToken: 'integration-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString()
    })
    setIntegrationSessionId(sid)

    const headers = getIntegratedRequestHeaders()
    expect(headers).toMatchObject({
      'x-session-id': sid,
      Authorization: 'Bearer integration-token'
    })
  })
})
