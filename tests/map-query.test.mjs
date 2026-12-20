import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceLocation } from '../src/services/deviceLocation.ts'
import { CATEGORIES } from '../src/services/nearby.ts'
import { districtCandidates, districtPlaces, lookupDistricts, nearbyScope, placeResults, queryIntent, requestPlaces, searchScope } from '../src/services/mapQuery.ts'

const city = { level: 'city', name: '成都市', adcode: '510100' }
const province = { level: 'province', name: '四川省', adcode: '510000', districtList: [city] }
const park = { name: '公园', type: '风景名胜;公园广场;公园', adcode: '510105' }
const category = queryIntent('公园').index
const parkRequest = { kind: 'category', term: '', category, center: null, district: null }
const noCenter = { getCenter() { assert.fail('不能擅自读取地图中心') }, getZoom: () => 16 }

const landmark = { ...parkRequest, kind: 'address', term: '井研中学' }
const nearby = { ...landmark, kind: 'keyword', center: { name: '测试中心', point: [0, 0] } }
const poi = (name, offset = 0) => ({ name, id: name + offset, address: '井研中学附近',
  location: { getLng: () => offset, getLat: () => 0 } })

test('从小学附近搜井研中学，学校本体优先，不把地址、其他学校和配套当成目标', () => {
  const unrelated = ['井研县城南小学校', '井研中学停车场', '井研中学迁建工程项目部', '井研县研城初级中学', '井研中学东门'].map(name => poi(name))
  const rows = [...unrelated, poi('四川省井研中学'), poi('井研县中学校'), poi('井研中学(新校区)'), poi('井研中学', 0.01)]
  for (const request of [landmark, nearby]) {
    const { places, byName } = placeResults(rows, { ...request, term: ' 井研 中学 ' })
    assert.equal(byName, true)
    assert.deepEqual(places.map(p => p.name), ['井研中学', '四川省井研中学', '井研中学(新校区)', '井研县中学校'])
    assert.deepEqual(placeResults(unrelated, request).places, [])
  }
})

test('先限定范围再匹配，范围外的同名地点不回填，同名按距离排序', () => {
  const close = poi('井研中学', 0.005)
  const far = poi('井研中学', 0.012)
  const outside = poi('井研中学', 0.03)
  assert.deepEqual(placeResults([outside, far, close], nearby).places.map(p => p.id), [close.id, far.id])
  assert.deepEqual(placeResults([outside], nearby).places, [])
  const local = { ...poi('测试中学(北校区)'), adcode: city.adcode }
  const other = { ...poi('测试中学'), adcode: '510600' }
  assert.deepEqual(placeResults([other, local], { ...landmark, term: '测试中学', district: city }).places, [local])
})

test('普通地标匹配先于前十截断，类别检索仍按距离排序', () => {
  const rows = Array.from({ length: 12 }, (_, i) => poi('示例中心停车场' + i))
  rows.push(poi('示例中心', 0.01))
  for (const request of [nearby, landmark]) {
    const { places } = placeResults(rows, { ...request, term: '示例中心' })
    assert.equal(places.length, 10)
    assert.equal(places[0].name, '示例中心')
  }
  for (const term of ['中学', '小学', '幼儿园', '大学', '咖啡']) {
    assert.equal(queryIntent(term).kind, 'local')
    const { places, byName } = placeResults([poi(term, 0.01), poi('较近的匹配项')], { ...nearby, term })
    assert.equal(byName, false)
    assert.equal(places[0].name, '较近的匹配项')
  }
})

function fakePlaces() {
  const log = []
  const api = {
    LngLat: class { constructor(x, y) { this.point = [x, y] } },
    PlaceSearch: class {
      constructor(options) { this.options = options }
      search(term, callback) {
        log.push({ scope: 'text', options: this.options, term })
        callback('no_data', {})
      }
      searchNearBy(term, center, radius, callback) {
        log.push({ scope: 'nearby', center, radius, term, options: this.options })
        callback('no_data', {})
      }
    },
  }
  return { api, log }
}

test('未选范围先定位，四个分类共用一次转换后的中心和 1500 米半径', async () => {
  const { api, log } = fakePlaces()
  let fixes = 0, conversions = 0, anchor = null
  for (const [category, item] of CATEGORIES.entries()) {
    const scope = nearbyScope(anchor, null, false, false, noCenter, true)
    if (scope.kind === 'locate') {
      anchor = await deviceLocation({ getCurrentPosition(ok) {
        fixes++
        ok({ coords: { longitude: 1, latitude: 1, accuracy: 20 }, timestamp: Date.now() })
      } }, { convertFrom(_point, _type, done) {
        conversions++
        done('complete', { locations: [{ getLng: () => 1.001, getLat: () => 1.002 }] })
      } }, new AbortController().signal)
    }
    const next = nearbyScope(anchor, null, false, false, noCenter, true)
    assert.equal(next.kind, 'center')
    requestPlaces(api, { ...parkRequest, category, center: next.center }, () => {})
    assert.equal(log[category].scope, 'nearby')
    assert.equal(log[category].options.type, item.type)
    assert.equal(log[category].radius, 1500)
    assert.deepEqual(log[category].center.point, [1.001, 1.002])
  }
  assert.equal(fixes, 1)
  assert.equal(conversions, 1)
  assert.equal(log.length, 4)
})

test('浏览地图不切换中心，明确搜索此区域才采用停稳的街区中心', () => {
  const anchor = { name: '手动选点', point: [1, 1] }
  const map = { getZoom: () => 16, getCenter: () => ({ getLng: () => 2, getLat: () => 2 }) }
  assert.equal(nearbyScope(anchor, null, false, false, map, false).center, anchor)
  assert.equal(nearbyScope(anchor, null, false, true, map, true).kind, 'zoom')
  assert.equal(nearbyScope(null, null, false, true, { ...map, getZoom: () => 4 }, false).kind, 'zoom')
  assert.deepEqual(nearbyScope(anchor, null, false, true, map, false).center.point, [2, 2])
  assert.equal(nearbyScope(null, city, false, false, noCenter, false).region, city)
  assert.equal(nearbyScope(null, null, true, false, noCenter, false).kind, 'choose')
})

test('公园及附近类别词必须有明确范围，不能走全国地址搜索', () => {
  const { api, log } = fakePlaces()
  for (const term of ['公园', ' 公 园 ', '附近的公园', '找公园', '公园散步', 'park']) {
    const q = queryIntent(term)
    assert.equal(q.kind, 'category')
    assert.equal(CATEGORIES[q.index].type, '110101')
    assert.equal(requestPlaces(api, { ...parkRequest, kind: 'address', term }, assert.fail), false)
  }
  for (const term of ['餐厅', '咖啡', '运动场馆', '附近的早餐店', '便利店']) {
    assert.equal(requestPlaces(api, { ...parkRequest, kind: 'address', term }, assert.fail), false)
  }
  assert.equal(requestPlaces(api, parkRequest, assert.fail), false)
  assert.equal(log.length, 0)
})

test('定位失败、拒绝、低精度、过期时，即使地图已经放大也不能自动查询公园', async () => {
  const { api, log } = fakePlaces()
  for (const code of [1, 2, 3, 0, -1]) {
    const geo = { getCurrentPosition(ok, fail) {
      if (code > 0) return fail({ code })
      ok({ coords: { longitude: 100, latitude: 30, accuracy: code ? 20 : 5000 }, timestamp: code ? 1 : Date.now() })
    } }
    await assert.rejects(deviceLocation(geo, { convertFrom: assert.fail }, new AbortController().signal), /拒绝|未能获取|超时|未采用|过期/)
    const scope = searchScope(null, null, false, noCenter, false)
    assert.equal(scope.center, null)
    assert.equal(requestPlaces(api, { ...parkRequest, center: scope.center }, assert.fail), false)
  }
  assert.equal(log.length, 0)
})

test('明确中心优先，按 1.5 公里检索公园，无结果时不扩大或回退', () => {
  const { api, log } = fakePlaces()
  const anchor = { name: '测试中心', point: [100, 30] }
  const scope = searchScope(anchor, province, false, noCenter, true)
  assert.equal(scope.region, null)
  requestPlaces(api, { ...parkRequest, center: scope.center }, status => assert.equal(status, 'no_data'))
  assert.equal(log.length, 1)
  assert.equal(log[0].scope, 'nearby')
  assert.deepEqual(log[0].center.point, anchor.point)
  assert.equal(log[0].radius, 1500)
  assert.equal(log[0].options.type, '110101')
  assert.equal(log[0].term, '')
})

test('四川只提供有效行政区及下级候选，拒绝同名学校和其他省的候选', async () => {
  for (const term of ['四川', '四川省', ' 四川 ']) {
    const query = queryIntent(term)
    assert.equal(query.kind, 'district')
    assert.equal(query.regionOnly, true)
    const api = {
      DistrictSearch: class {
        constructor(options) { assert.equal(options.subdistrict, 1) }
        search(name, done) {
          assert.equal(name, query.term)
          done('complete', { districtList: [
            { ...province, districtList: [city, city, { ...city, adcode: '110100' }] },
            { ...city, name: '四川大学' }, { ...city, name: '四川学校' },
          ] })
        }
      },
    }
    const choices = await lookupDistricts(api, query.term, new AbortController().signal)
    assert.deepEqual(choices.map(item => item.name), ['四川省', '成都市'])
    assert.equal(requestPlaces({}, { ...parkRequest, kind: 'address', term }, assert.fail), false)
  }
  assert.equal(queryIntent('四川大学').regionOnly, false)
  assert.deepEqual(districtCandidates('四川大学', [province]), [])
  assert.deepEqual(districtCandidates('成都', [city]), [city])
})

test('行政区无结果、异常或取消后不返回地点，过期响应不能接管地图', async () => {
  const query = (status, signal = new AbortController().signal) => lookupDistricts({
    DistrictSearch: class { search(_term, cb) { cb(status, {}) } },
  }, '四川', signal)
  assert.deepEqual(await query('no_data'), [])
  await assert.rejects(query('error'))
  await assert.rejects(query('complete'))
  let finish
  const controller = new AbortController()
  const pending = lookupDistricts({ DistrictSearch: class { search(_term, cb) { finish = cb } } }, '四川', controller.signal)
  controller.abort()
  finish('complete', { districtList: [province] })
  await assert.rejects(pending, /interrupted/)
})

test('选择区域只用行政区限搜，不用其中心冒充定位，不接受跨区、缺编码或非公园结果', () => {
  const { api, log } = fakePlaces()
  const scope = searchScope(null, city, false, noCenter, false)
  assert.equal(scope.center, null)
  requestPlaces(api, { ...parkRequest, district: scope.region }, status => assert.equal(status, 'no_data'))
  assert.equal(log.length, 1)
  assert.deepEqual(log[0].options, { city: city.adcode, citylimit: true, type: '110101', extensions: 'all', pageSize: 25 })
  const otherCity = { ...park, adcode: '510600' }
  const input = [park, otherCity, { ...park, adcode: '110101' }, { ...park, adcode: null }, { ...park, name: '公园售票处' }]
  assert.deepEqual(districtPlaces(input, city, '110101'), [park])
  assert.deepEqual(districtPlaces(input, province, '110101'), [park, otherCity])
  assert.deepEqual(districtPlaces(input, { level: 'district', adcode: '510104' }, '110101'), [])
})

test('仅主动拖动并停稳后才接受地图中心', () => {
  const map = { getZoom: () => 15, getCenter: () => ({ getLng: () => 100, getLat: () => 30 }) }
  assert.equal(searchScope(null, null, false, map, false).center, null)
  assert.equal(searchScope(null, null, true, map, true).center, null)
  assert.equal(searchScope(null, null, true, map, false).center.name, '地图中心')
})
