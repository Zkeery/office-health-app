import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceLocation, manualPreview } from '../src/services/deviceLocation.ts'
import { searchCenter } from '../src/services/nearby.ts'

const position = (accuracy = 30, age = 0) => ({
  coords: { longitude: 121.44078, latitude: 31.22542, accuracy },
  timestamp: Date.now() - age,
})
const fix = (accuracy, age) => ({ getCurrentPosition(ok) { ok(position(accuracy, age)) } })
const never = { convertFrom() { assert.fail('不应发送不可用的位置') } }
const signal = () => new AbortController().signal

test('设备坐标只转一次，确认后的高德坐标锁定用于周边检索', async () => {
  let calls = 0
  const geo = {
    getCurrentPosition(ok, _fail, options) {
      assert.equal(options.enableHighAccuracy, true)
      assert.equal(options.maximumAge, 0)
      ok(position(28.2))
    },
  }
  const api = {
    convertFrom(point, source, done) {
      calls++
      assert.deepEqual(point, [121.44078, 31.22542])
      assert.equal(source, 'gps')
      done('complete', { locations: [{ getLng: () => 121.44532, getLat: () => 31.223505 }] })
    },
  }
  const center = await deviceLocation(geo, api, signal())
  assert.deepEqual(center.point, [121.44532, 31.223505])
  assert.equal(center.accuracy, 29)
  assert.equal(searchCenter(center, {}, true), center)
  assert.equal(calls, 1)
})

test('拒绝公里级、精度未知、无效及过期结果，不交给高德转换', async () => {
  for (const accuracy of [4200, 501, 0, NaN, -1, Infinity]) {
    await assert.rejects(deviceLocation(fix(accuracy), never, signal()), /精度无效|未采用/)
  }
  await assert.rejects(deviceLocation(fix(10, 60000), never, signal()), /过期/)
  const zero = { getCurrentPosition(ok) { ok({ ...position(), coords: { longitude: 0, latitude: 0, accuracy: 5 } }) } }
  await assert.rejects(deviceLocation(zero, never, signal()), /无效/)
})

test('定位权限拒绝、超时和不可用时明确提示，不回退到 IP 定位', async () => {
  for (const [code, error] of [[1, /权限被拒绝/], [2, /未能获取/], [3, /超时/]]) {
    const geo = { getCurrentPosition(_ok, fail) { fail({ code }) } }
    await assert.rejects(deviceLocation(geo, never, signal()), error)
  }
  await assert.rejects(deviceLocation(undefined, never, signal()), /不支持/)
})

test('转换失败或返回异地坐标时不采用原坐标', async () => {
  for (const loc of [undefined, { getLng: () => 116, getLat: () => 40 }, { getLng: () => NaN, getLat: () => 31.22 }]) {
    const api = { convertFrom(_point, _source, done) { done('complete', { locations: [loc] }) } }
    await assert.rejects(deviceLocation(fix(500), api, signal()), /转换/)
  }
})

test('拖动地图或离开后，迟到的定位不得再发送给高德', async () => {
  let late
  const geo = { getCurrentPosition(callback) { late = callback } }
  const controller = new AbortController()
  const request = deviceLocation(geo, never, controller.signal)
  controller.abort()
  late(position())
  await assert.rejects(request, /取消/)
})

function mockBrowser(t, state = 'prompt') {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const status = Object.assign(new EventTarget(), { state })
  const phases = []
  const options = { permissions: { query: async () => status }, onProgress: message => phases.push(message) }
  const requests = []
  const geo = { getCurrentPosition(ok, fail, config) { requests.push({ ok, fail, config }) } }
  const change = state => {
    status.state = state
    status.dispatchEvent(new Event('change'))
  }
  return { options, phases, change, requests, geo, tick: ms => t.mock.timers.tick(ms) }
}

const convert = {
  convertFrom([lng, lat], _source, done) {
    done('complete', { locations: [{ getLng: () => lng, getLat: () => lat }] })
  },
}

test('本次允许前的等待不挤占设备和高德各自的时间，转换只发起一次', async t => {
  const { options, phases, change, requests, geo, tick } = mockBrowser(t)
  let converted = 0
  const api = { convertFrom(...args) { converted++; setTimeout(() => convert.convertFrom(...args), 9000) } }
  const result = deviceLocation(geo, api, signal(), options)
  await Promise.resolve()
  tick(55000)
  change('granted')
  assert.match(phases.at(-1), /已获授权/)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].config.timeout, 20000)
  tick(19000)
  requests[0].ok(position())
  requests[0].ok(position())
  requests[0].fail({ code: 3 })
  assert.match(phases.at(-1), /转换/)
  tick(9000)
  assert.equal((await result).accuracy, 30)
  assert.equal(converted, 1)
  change('denied')
  assert.equal(phases.length, 3)
})

test('未收到授权状态和已授权后无响应分开处理，迟到结果不转换', async t => {
  const { options, change, requests, geo, tick } = mockBrowser(t)
  let calls = 0
  const api = { convertFrom() { calls++ } }
  const prompt = deviceLocation(geo, api, signal(), options)
  await Promise.resolve()
  tick(60000)
  await assert.rejects(prompt, /授权弹窗/)
  change('granted')
  const silent = deviceLocation(geo, api, signal(), options)
  await Promise.resolve()
  tick(25000)
  await assert.rejects(silent, /已获网站授权/)
  for (const request of requests) request.ok(position())
  assert.equal(calls, 0)
})

test('Mac 网站已获授权后仍可能原生超时，提示检查宿主应用，不判定系统拒绝', async t => {
  const { options, geo, requests } = mockBrowser(t, 'granted')
  const result = deviceLocation(geo, never, signal(), { ...options, macOS: true })
  await Promise.resolve()
  requests[0].fail({ code: 3 })
  await assert.rejects(result, error => {
    assert.match(error.message, /网站已获授权.*设备定位超时/)
    assert.match(error.message, /系统设置.*定位服务.*ChatGPT/)
    assert.doesNotMatch(error.message, /拒绝|已关闭/)
    return error.canRetryStandard
  })
  assert.equal(requests.length, 1)
})

test('宿主授权提示按平台区分，不将转换错误归因于应用权限', async () => {
  const geo = { getCurrentPosition(_ok, fail) { fail({ code: 1 }) } }
  await assert.rejects(deviceLocation(geo, never, signal(), { macOS: true }), /网站权限.*ChatGPT/)
  await assert.rejects(deviceLocation(geo, never, signal()), error =>
    /打开网页的应用/.test(error.message) && !error.message.includes('ChatGPT'))
  const api = { convertFrom(_point, _source, done) { done('error') } }
  await assert.rejects(deviceLocation(fix(), api, signal(), { macOS: true }), error =>
    /转换/.test(error.message) && !error.message.includes('定位服务'))
})

test('一次性授权没有状态变化时，20 秒原生超时不误报拒绝或地图转换失败', async t => {
  const { options, geo, requests, tick, phases } = mockBrowser(t)
  let conversions = 0
  const result = deviceLocation(geo, { convertFrom() { conversions++ } }, signal(), options)
  await Promise.resolve()
  tick(20000)
  requests[0].fail({ code: 3 })
  await assert.rejects(result, error => {
    assert.match(error.message, /设备定位超时/)
    assert.doesNotMatch(error.message, /拒绝|已获授权|转换/)
    assert.equal(error.canRetryStandard, true)
    return true
  })
  tick(60000)
  requests[0].ok(position())
  assert.equal(requests.length, 1)
  assert.equal(phases.length, 1)
  assert.equal(conversions, 0)
})

test('不支持、拒绝或挂起的权限查询不能阻塞一次性定位', async t => {
  const { geo, requests, tick } = mockBrowser(t)
  for (const query of [undefined, () => { throw Error() }, async () => { throw Error() }, () => new Promise(() => {})]) {
    const result = deviceLocation(geo, convert, signal(), { permissions: query && { query } })
    await Promise.resolve()
    tick(21000)
    requests.at(-1).ok(position())
    assert.equal((await result).accuracy, 30)
  }
})

test('拒绝、已获授权后系统拒绝及取消均不自动重试或泄漏原始错误', async t => {
  const { options, geo, requests, change, phases } = mockBrowser(t)
  const denied = deviceLocation(geo, never, signal(), options)
  await Promise.resolve()
  change('denied')
  await assert.rejects(denied, /权限被拒绝/)
  change('granted')
  const blocked = deviceLocation(geo, never, signal(), options)
  await Promise.resolve()
  requests.at(-1).fail({ code: 1, message: 'private-provider-detail' })
  await assert.rejects(blocked, error => /系统/.test(error.message) && !error.message.includes('private-provider-detail') && !error.canRetryStandard)
  const controller = new AbortController()
  const aborted = deviceLocation(geo, never, controller.signal, options)
  controller.abort()
  const count = phases.length
  await assert.rejects(aborted, /取消/)
  change('granted')
  assert.equal(phases.length, count)
  assert.equal(requests.length, 3)
})

test('设备超时仅提示手动重试，普通模式仍不读缓存、不接受误差过大的结果', async t => {
  const { options, geo, requests } = mockBrowser(t, 'granted')
  const result = deviceLocation(geo, never, signal(), options)
  requests[0].fail({ code: 3 })
  await assert.rejects(result, error => error.canRetryStandard && /设备定位超时/.test(error.message))
  assert.equal(requests.length, 1)
  const retry = deviceLocation(geo, never, signal(), { ...options, highAccuracy: false })
  assert.equal(requests[1].config.enableHighAccuracy, false)
  assert.equal(requests[1].config.maximumAge, 0)
  requests[1].ok(position(501))
  await assert.rejects(retry, /未采用/)
})

test('转换无回调单独超时，不提示再次授权', async t => {
  const { tick } = mockBrowser(t)
  const result = deviceLocation(fix(), { convertFrom() {} }, signal())
  tick(10000)
  await assert.rejects(result, error => /高德转换超时/.test(error.message) && !error.canRetryStandard)
})

test('非安全上下文、页面策略禁用和预先取消均不启动定位', async () => {
  let calls = 0
  const geo = { getCurrentPosition() { calls++ } }
  await assert.rejects(deviceLocation(geo, never, signal(), { secure: false }), /HTTPS/)
  await assert.rejects(deviceLocation(geo, never, signal(), { policy: { allowsFeature: () => false } }), /页面策略/)
  await assert.rejects(deviceLocation(geo, never, AbortSignal.abort()), /取消/)
  assert.equal(calls, 0)
})

test('手动校正只保留地图选点，不沿用设备精度或再次转换', () => {
  const { longitude, latitude } = position().coords
  const point = [longitude, latitude]
  const selected = manualPreview(point)
  assert.equal(selected.point, point)
  assert.equal('accuracy' in selected, false)
  assert.equal(manualPreview([NaN, latitude]), null)
  assert.equal(manualPreview([longitude, Infinity]), null)
})
