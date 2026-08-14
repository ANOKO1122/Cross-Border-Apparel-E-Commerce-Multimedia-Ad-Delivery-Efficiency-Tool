import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isReactive, reactive } from 'vue'

import {
  destroyBridge,
  initBridge,
  onMessage,
  sendInitialized,
  sendToHost
} from './bridge'
import { rpcRequest } from './rpc'

describe('integration bridge', () => {
  beforeEach(() => {
    destroyBridge()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    destroyBridge()
  })

  it('可重复调用 initBridge 且只处理一次可信消息', () => {
    const handler = vi.fn()
    onMessage('HOST_INITIALIZE', handler)
    initBridge()
    initBridge()

    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://example.com',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_INITIALIZE',
        requestId: 'init-1',
        timestamp: Date.now(),
        payload: { sessionId: 'session' }
      }
    }))

    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('拒绝非可信 Origin 的消息', () => {
    const handler = vi.fn()
    onMessage('HOST_INITIALIZE', handler)
    initBridge()

    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://attacker.example',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_INITIALIZE',
        payload: {}
      }
    }))

    expect(handler).not.toHaveBeenCalled()
  })

  it('RPC 使用同一个 envelope requestId 匹配响应', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    initBridge()

    const pending = rpcRequest('collections.search', { query: 'summer' })
    const requestEnvelope = postMessage.mock.calls[0][0]
    expect(requestEnvelope.requestId).toMatch(/^rpc_/)
    expect(requestEnvelope.payload).toEqual({
      method: 'collections.search',
      params: { query: 'summer' }
    })

    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://example.com',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_RPC_RESPONSE',
        requestId: requestEnvelope.requestId,
        timestamp: Date.now(),
        payload: { ok: true, data: { items: ['summer'] } }
      }
    }))

    await expect(pending).resolves.toEqual({ items: ['summer'] })
  })

  it('RPC 将嵌套 Vue Proxy 转换为可克隆的纯 JSON', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    initBridge()

    const params = reactive({
      name: 'US audience',
      payload: {
        targetCountries: reactive(['US', 'CA']),
        excludedCountries: reactive(['GB'])
      }
    })
    const pending = rpcRequest('audiencePresets.create', params)
    const requestEnvelope = postMessage.mock.calls[0][0]

    expect(isReactive(requestEnvelope.payload.params)).toBe(false)
    expect(isReactive(requestEnvelope.payload.params.payload.targetCountries)).toBe(false)
    expect(requestEnvelope.payload.params).toEqual({
      name: 'US audience',
      payload: {
        targetCountries: ['US', 'CA'],
        excludedCountries: ['GB']
      }
    })

    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://example.com',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_RPC_RESPONSE',
        requestId: requestEnvelope.requestId,
        timestamp: Date.now(),
        payload: { ok: true, data: { id: 'preset-1' } }
      }
    }))

    await expect(pending).resolves.toEqual({ id: 'preset-1' })
  })

  it('RPC 按正式 ok=false 契约返回宿主错误', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    initBridge()

    const pending = rpcRequest('copyPresets.list')
    const requestEnvelope = postMessage.mock.calls[0][0]
    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://example.com',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_RPC_RESPONSE',
        requestId: requestEnvelope.requestId,
        timestamp: Date.now(),
        payload: { ok: false, error: 'preset denied' }
      }
    }))

    await expect(pending).rejects.toThrow('preset denied')
  })

  it('固定商品SPU匹配RPC使用店铺和有序SPU数组', async () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    initBridge()

    const pending = rpcRequest('products.resolveBySpus', {
      shopId: 'shop-1',
      spus: ['SPU-B', 'SPU-A']
    })
    const requestEnvelope = postMessage.mock.calls[0][0]
    expect(requestEnvelope.payload).toEqual({
      method: 'products.resolveBySpus',
      params: { shopId: 'shop-1', spus: ['SPU-B', 'SPU-A'] }
    })

    window.dispatchEvent(new MessageEvent('message', {
      source: window.parent,
      origin: 'https://example.com',
      data: {
        channel: 'fb-auto.ronghe',
        version: '1.0',
        type: 'HOST_RPC_RESPONSE',
        requestId: requestEnvelope.requestId,
        timestamp: Date.now(),
        payload: { ok: true, data: { items: [], missingSpus: ['SPU-B', 'SPU-A'] } }
      }
    }))

    await expect(pending).resolves.toEqual({ items: [], missingSpus: ['SPU-B', 'SPU-A'] })
  })

  it('sendToHost 使用正式宿主 Origin', () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    sendToHost('RONGHE_READY', {})
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'RONGHE_READY' }),
      'https://example.com'
    )
  })

  it('RONGHE_INITIALIZED ACK 绑定完成初始化的session', () => {
    const postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    sendInitialized('session-1')
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RONGHE_INITIALIZED',
        payload: { initialized: true, sessionId: 'session-1' }
      }),
      'https://example.com'
    )
  })
})
