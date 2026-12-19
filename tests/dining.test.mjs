import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import { restaurantHandler, searchRestaurants } from '../server/dining.ts'
import { rankRestaurants } from '../src/services/nearby.ts'

const point = [121.44532, 31.223505]
const query = { point, term: '素食' }
const host = '127.0.0.1:53781'
const headers = { host, origin: 'http://' + host, 'content-type': 'application/json' }

async function request(input, handler, patch = {}) {
  const req = Object.assign(Readable.from([JSON.stringify(input)]), { headers, method: 'POST' }, patch)
  const res = Object.assign(new EventEmitter(), {
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = JSON.parse(body) },
  })
  await handler(req, res)
  return res
}

function mock(nearby, details, calls = []) {
  return async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://mcp.amap.com/mcp')
    assert.equal(options.redirect, 'error')
    const { id, method, params } = JSON.parse(options.body)
    calls.push({ method, params })
    if (method === 'initialize') {
      return Response.json({ id, result: { protocolVersion: '2025-03-26' } }, { headers: { 'Mcp-Session-Id': 'test-only' } })
    }
    assert.equal(options.headers['mcp-session-id'], 'test-only')
    if (method === 'notifications/initialized') return new Response(null, { status: 202 })
    assert.equal(method, 'tools/call')
    const body = params.name === 'maps_around_search' ? { pois: nearby } : details(params.arguments.id)
    const result = { content: [{ type: 'text', text: JSON.stringify(body) }] }
    return new Response('event: message\r\ndata: ' + JSON.stringify({ id, result }) + '\r\n\r\n', { headers: { 'Content-Type': 'text/event-stream' } })
  }
}

const row = { name: '素食小馆', typecode: '050000', id: 'a' }
const detail = { name: '素食小馆', address: '示例街', type: '餐饮服务;快餐厅', location: point.join(','), cost: '28.00', rating: '4.5', photo: 'private-data' }

test('MCP 初始化、周边搜索、详情联动，去重并剔除无关地点，只返回白名单字段', async () => {
  const calls = []
  const send = mock([row, row, { ...row, typecode: '070000', id: 'b' }, { ...row, name: '烤肉', id: 'c' }], () => detail, calls)
  const res = await request(query, restaurantHandler(() => 'private-key', send))
  assert.equal(res.status, 200)
  assert.equal(res.headers['Cache-Control'], 'no-store')
  assert.deepEqual(calls.map(q => q.method), ['initialize', 'notifications/initialized', 'tools/call', 'tools/call'])
  assert.deepEqual(calls[2].params, { name: 'maps_around_search', arguments: { location: point.join(','), keywords: '素食', radius: '1500' } })
  assert.deepEqual(calls[3].params, { name: 'maps_search_detail', arguments: { id: 'a' } })
  assert.deepEqual(res.body, { partial: false, restaurants: [
    { id: 'a', name: detail.name, type: detail.type, address: detail.address, cost: 28, rating: 4.5, point },
  ] })
})

test('拒绝非同源、任意工具、非法坐标、原始饮食档案和超长请求', async () => {
  const handler = restaurantHandler(() => assert.fail('输入错误时不得取用 Key'))
  for (const body of [{ ...query, term: '任意字符串' }, { ...query, name: 'maps_weather' }, { ...query, note: '私人备注' },
    { ...query, point: [0, 0] }, { ...query, point: [180, 111] }, { ...query, point: [null, 1] }]) {
    assert.equal((await request(body, handler)).status, 400)
  }
  assert.equal((await request({ term: 'x'.repeat(600) }, handler)).status, 413)
  assert.equal((await request(query, handler, { headers: { ...headers, origin: 'https://other.example' } })).status, 403)
  assert.equal((await request(query, handler, { method: 'GET' })).status, 403)
})

test('无配置、上游鉴权失败、无结果分开处理，错误不回显密钥', async () => {
  assert.equal((await request(query, restaurantHandler(() => ''))).status, 503)
  const handler = restaurantHandler(() => 'private-key', async () => Response.json({ info: 'INVALID_USER_KEY private-key' }))
  const res = await request(query, handler)
  assert.equal(res.status, 502)
  assert.deepEqual(res.body, { error: 'unavailable' })
  assert.deepEqual((await request(query, restaurantHandler(() => 'key', mock([], null)))).body, { restaurants: [], partial: false })
})

test('详情临时失败仅重试一次，剔除错误坐标、错误类型，缺价不伪造', async () => {
  let count = 0
  const send = mock([row, { ...row, id: 'b' }, { ...row, id: 'c' }], id => {
    if (id === 'a' && !count++) throw new Error('temporary')
    if (id === 'b') return { ...detail, type: '生活服务' }
    if (id === 'c') return { ...detail, location: 'NaN,31' }
    return { ...detail, cost: [], rating: '0' }
  })
  const result = await searchRestaurants('key', point, '素食', new AbortController().signal, send)
  assert.equal(count, 2)
  assert.equal(result.restaurants.length, 1)
  assert.equal(result.restaurants[0].cost, null)
  assert.equal(result.restaurants[0].rating, null)
})

test('同一位置按预算与饮食偏好筛选，优先已知人均、近距离，缺价排后', () => {
  const place = (name, cost, lng) => ({ name, cost, type: '餐饮服务', point: [lng, point[1]] })
  const rows = [
    place('拌面馆', 28, 121.448), place('无价面馆', null, 121.446), place('辣面馆', 20, 121.446),
    place('超远面馆', 12, 120), place('咖啡', 10, 121.446), place('近处面馆', 30, 121.447), place('贵面馆', 55, 121.448),
  ]
  const result = rankRestaurants(rows, { point }, '面馆', 30, true)
  assert.deepEqual(result.matches.map(row => row.name), ['近处面馆', '拌面馆', '无价面馆'])
  assert.equal(result.above, 1)
  assert.equal(rankRestaurants(rows, { point }, '面馆', 55, false).matches.length, 5)
  assert.deepEqual(rankRestaurants(rows, { point }, '素食', 55, false).matches, [])
})

test('部分详情不可用时标为不完整，不用缺失的商家凑数', async () => {
  const send = mock([row, { ...row, id: 'b' }], id => {
    if (id === 'a') throw new Error('temporary')
    return detail
  })
  const result = await searchRestaurants('key', point, '素食', new AbortController().signal, send)
  assert.equal(result.partial, true)
  assert.deepEqual(result.restaurants.map(p => p.id), ['b'])
})
