import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CATEGORIES, isPark, nearbyPlaces, searchCenter } from '../src/services/nearby.ts'

const origin = { name: '静安寺', point: [121.44532, 31.223505] }
const point = (x, y) => ({ getLng: () => x, getLat: () => y })
const place = (name, x, type = '') => ({ name, location: point(x, origin.point[1]), type })

test('切换分类不读取动画过程中的城市中心，选中的搜索坐标始终优先', () => {
  const movingMap = { getZoom() { assert.fail('不应读取动画缩放') }, getCenter() { assert.fail('不应读取过渡中心') } }
  for (const category of CATEGORIES) {
    assert.deepEqual(searchCenter(origin, movingMap, true), origin, category.label)
    assert.deepEqual(searchCenter(origin, movingMap, false), origin, category.label)
  }
})

test('拖动后仅在街区尺度且停稳时使用新中心，固定查询瞬间的坐标', () => {
  let lng = 121.45
  const map = { getZoom: () => 15, getCenter: () => point(lng, 31.2) }
  assert.equal(searchCenter(null, map, true), null)
  assert.equal(searchCenter(null, { ...map, getZoom: () => 4 }, false), null)
  const center = searchCenter(null, map, false)
  lng = 121.46
  assert.deepEqual(center.point, [121.45, 31.2])
  assert.deepEqual(searchCenter(null, map, false).point, [121.46, 31.2])
})

test('严格限制 1.5 公里并排序，剔除跨城和无效坐标', () => {
  const results = nearbyPlaces([
    place('跨城', 120.9), place('远', 121.455), place('近', 121.446),
    place('无效', NaN), place('超范围', 121.462),
  ], origin, '050000')
  assert.deepEqual(results.map(x => x.name), ['近', '远'])
  assert(results.every(x => x.distanceMeters <= 1500))
})

test('公园使用专用分类并排除售票处、广场、门和非公园子地点', () => {
  const park = CATEGORIES.find(c => c.label === '公园散步')
  assert.equal(park.type, '110101')
  const type = '风景名胜;公园广场;公园'
  for (const name of ['静安寺售票处', '静安寺广场', '静安公园-静安寺广场', '静安公园东门', '公园停车场', '公园-亭子']) {
    assert(!isPark({ name, type }), name)
  }
  assert(!isPark({ name: '静安公园', type: '交通设施服务;地铁站;地铁站' }))
  assert(!isPark({ name: '其他', typecode: '110105' }))
  assert(isPark({ name: '静安公园', type }))
  assert(isPark({ name: '延华园', typecode: '110101' }))
  assert.deepEqual(nearbyPlaces([place('静安公园', 121.446, type), place('广场', 121.447, type)], origin, park.type).map(p => p.name), ['静安公园'])
})

test('餐单关键词过滤无关店铺，没有合适结果时不自动退回全部餐饮', () => {
  const results = [place('果木烟熏烤肉', 121.446), place('静安素面', 121.448), place('无上素味', 121.45)]
  assert.deepEqual(nearbyPlaces(results, origin, '050000', '素食').map(p => p.name), ['静安素面', '无上素味'])
  assert.deepEqual(nearbyPlaces(results, origin, '050000', '汉堡'), [])
  assert.equal(nearbyPlaces(results, origin, '050000').length, 3)
})
