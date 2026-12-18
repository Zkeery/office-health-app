import assert from 'node:assert/strict'
import { test } from 'node:test'

test('地图 SDK 超时或失败后重新请求，旧任务不能覆盖新结果', async t => {
  const scripts = []
  let timeout
  let requests = 0
  const browser = {
    location: { origin: 'https://example.invalid' },
    setTimeout(callback) { timeout = callback; return 1 },
    clearTimeout() { timeout = undefined },
  }
  const document = {
    createElement: () => ({}),
    body: { appendChild: script => scripts.push(script) },
  }
  const fetch = async path => {
    assert.equal(path, '/api/maps/config')
    requests++
    return { ok: true, json: async () => ({ configured: true, key: 'test-only' }) }
  }
  for (const [name, value] of Object.entries({ window: browser, document, fetch })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else delete globalThis[name]
    })
  }
  // Use the installed loader, intercepting script insertion without network access.
  const { loadMap, MapLoadTimeout } = await import('../src/services/amap.ts')
  const flush = () => new Promise(resolve => setImmediate(resolve))
  const first = loadMap()
  assert.equal(loadMap(), first)
  await flush()
  assert.equal(scripts.length, 1)
  timeout()
  await assert.rejects(first, MapLoadTimeout)
  const second = loadMap()
  await flush()
  assert.equal(scripts.length, 2)
  scripts[1].onerror(new Error('offline'))
  await assert.rejects(second, /offline/)
  const third = loadMap()
  await flush()
  assert.equal(scripts.length, 3)
  const sdk = {}
  browser.AMap = sdk
  const callback = new URL(scripts[2].src).searchParams.get('callback')
  browser[callback]()
  assert.equal(await third, sdk)
  assert.equal(timeout, undefined)
  scripts[0].onerror(new Error('late error'))
  await flush()
  assert.equal(await loadMap(), sdk)
  assert.equal(requests, 3)
})
