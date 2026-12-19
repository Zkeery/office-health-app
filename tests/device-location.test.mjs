import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceLocation } from '../src/services/deviceLocation.ts'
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
