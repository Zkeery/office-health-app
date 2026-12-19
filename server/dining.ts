import { setTimeout as pause } from 'node:timers/promises'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { loadEnv, type Connect, type Plugin } from 'vite'
import { matchesDish, keywords, SEARCH_RADIUS, type RestaurantDetail } from '../src/data/dining.ts'

type Json = Record<string, unknown>
const record = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x)
const text = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 180) : ''
const positive = (x: unknown) => (typeof x === 'number' || typeof x === 'string') &&
  Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null

function validPoint(p: unknown): p is [number, number] {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 && (p[0] !== 0 || p[1] !== 0)
}

function keyFor(mode: string) {
  const configured = loadEnv(mode, process.cwd(), 'AMAP_MCP_KEY').AMAP_MCP_KEY?.trim()
  if (configured) return configured
  try { return readFileSync(join(homedir(), '.config/office-health-app/amap-mcp.key'), 'utf8').trim() }
  catch { return '' }
}

async function rpcResult(response: Response, id: number) {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return response.json()
  if (!response.body) throw new Error('empty stream')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('no MCP response')
      buffer += decoder.decode(value, { stream: true })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop()!
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(s => s.startsWith('data:')).map(s => s.slice(5)).join('\n')
        if (data) {
          const result = JSON.parse(data)
          if (result.id === id) return result
        }
      }
    }
  } finally { await reader.cancel() }
}

// A single short-lived Streamable HTTP session per nearby search. No user-controlled
// destination, tool name or arbitrary tool arguments are exposed to the browser.
async function openMcp(key: string, signal: AbortSignal, send: typeof fetch) {
  const url = new URL('https://mcp.amap.com/mcp')
  url.searchParams.set('key', key)
  let session = ''
  let version = '2025-03-26'
  let counter = 0
  async function rpc(method: string, params: Json) {
    const id = method === 'notifications/initialized' ? undefined : ++counter
    const response = await send(url, {
      method: 'POST', redirect: 'error', signal,
      headers: {
        'content-type': 'application/json', accept: 'application/json, text/event-stream',
        ...(session && { 'mcp-session-id': session }),
        ...(method !== 'initialize' && { 'mcp-protocol-version': version }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    if (!response.ok) throw new Error('unavailable')
    if (method === 'initialize') session = response.headers.get('mcp-session-id') ?? ''
    if (!id) { await response.body?.cancel(); return {} }
    const packet = await rpcResult(response, id)
    if (packet?.id !== id || !record(packet.result) || packet.result.isError) throw new Error('MCP failed')
    return packet.result as Json
  }
  const hello = await rpc('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'office-health', version: '1.0' } })
  if (!text(hello.protocolVersion)) throw new Error('invalid initialization')
  version = text(hello.protocolVersion)
  await rpc('notifications/initialized', {})
  return async (name: 'maps_around_search' | 'maps_search_detail', args: Json): Promise<Json> => {
    const result = await rpc('tools/call', { name, arguments: args })
    if (record(result.structuredContent)) return result.structuredContent
    const block = Array.isArray(result.content) && result.content.find(item => item?.type === 'text')
    const value = JSON.parse(block?.text)
    if (!record(value)) throw new Error('invalid tool result')
    return value
  }
}

function restaurant(id: string, detail: Json): RestaurantDetail | null {
  const point = text(detail.location).split(',').map(n => n.trim() ? Number(n) : NaN)
  const name = text(detail.name)
  const type = text(detail.type)
  if (!name || !validPoint(point) || !type.startsWith('餐饮服务')) return null
  const rating = positive(detail.rating)
  return { id, name, type, address: text(detail.address), point, cost: positive(detail.cost), rating: rating && rating <= 5 ? rating : null }
}

export async function searchRestaurants(key: string, point: [number, number], term: string, signal: AbortSignal, send = fetch) {
  const call = await openMcp(key, signal, send)
  const { pois } = await call('maps_around_search', { location: point.join(','), keywords: term, radius: String(SEARCH_RADIUS) })
  if (!Array.isArray(pois)) throw new Error('invalid nearby result')
  // Fetch the strongest matches first. For vegetarian searches, avoid spending
  // detail quota on businesses without any evidence of a relevant food offering.
  const candidates = pois.filter(p => /^05/.test(text(p?.typecode)) && text(p?.id))
  const related = (p: Json) => matchesDish({ name: text(p.name) }, term)
  const sorted = [...candidates.filter(related), ...(term === '素食' ? [] : candidates.filter(p => !related(p)))]
  const ids = [...new Set(sorted.map(p => text(p.id)))].slice(0, 6)
  const restaurants: RestaurantDetail[] = []
  let failed = 0
  for (const id of ids) {
    signal.throwIfAborted()
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await pause(850, undefined, { signal })
      try {
        const value = restaurant(id, await call('maps_search_detail', { id }))
        if (value) restaurants.push(value)
        break
      } catch {
        signal.throwIfAborted()
        if (attempt) failed++
      }
    }
  }
  if (failed && !restaurants.length) throw new Error('details unavailable')
  return { restaurants, partial: failed > 0 }
}

export function restaurantHandler(key: () => string, send = fetch): Connect.NextHandleFunction {
  let active = 0
  return async (req, res) => {
    const reply = (status: number, body: Json) => {
      if (res.destroyed) return
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    const host = req.headers.host || ''
    if (req.method !== 'POST' || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '') ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
      !['http://' + host, 'https://' + host].includes(req.headers.origin || '')) return reply(403, { error: 'forbidden' })
    let input: unknown
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 512) return reply(413, { error: 'size' })
      }
      input = JSON.parse(raw)
    } catch { return reply(400, { error: 'json' }) }
    if (!record(input) || !validPoint(input.point) || typeof input.term !== 'string' ||
      !Object.values(keywords).includes(input.term) || Object.keys(input).length !== 2) return reply(400, { error: 'invalid' })
    if (active >= 3) return reply(429, { error: 'busy' })
    const controller = new AbortController()
    const deadline = AbortSignal.timeout(18000)
    res.once('close', () => controller.abort())
    active++
    try {
      const secret = key()
      if (!secret) return reply(503, { error: 'unconfigured' })
      const signal = AbortSignal.any([controller.signal, deadline])
      reply(200, await searchRestaurants(secret, input.point, input.term, signal, send))
    } catch { reply(deadline.aborted ? 504 : 502, { error: 'unavailable' }) }
    finally { active-- }
  }
}

export function diningIntegration(mode: string): Plugin {
  const handler = restaurantHandler(() => keyFor(mode))
  const install = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use('/api/maps/restaurants', handler)
  }
  return { name: 'amap-mcp-dining', configureServer: install, configurePreviewServer: install }
}
