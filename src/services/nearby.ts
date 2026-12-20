import type { Place } from './amap'

import { matchesDish, SEARCH_RADIUS, type RestaurantDetail } from '../data/dining.ts'

export const RADIUS = SEARCH_RADIUS
export const CATEGORIES = [
  { label: '全部餐饮', type: '050000', icon: 'food' },
  { label: '咖啡茶饮', type: '050500|050600|050700', icon: 'cup' },
  { label: '公园散步', type: '110101', icon: 'tree' },
  { label: '运动场馆', type: '080100', icon: 'sport' },
] as const

export type Center = { name: string; point: [number, number]; manual?: true }

export function pointOf(location: AMap.LngLat): [number, number] {
  return [location.getLng(), location.getLat()]
}

// A selected POI takes precedence over the interpolated center of a moving map.
export function searchCenter(anchor: Center | null, map: Pick<AMap.Map, 'getZoom' | 'getCenter'>, moving: boolean): Center | null {
  if (anchor) return anchor
  if (moving || map.getZoom() < 12) return null
  return { name: '地图中心', point: pointOf(map.getCenter()) }
}

function meters([x, y]: number[], [lon, lat]: number[]) {
  const rad = Math.PI / 180
  const a = Math.sin((lat - y) * rad / 2) ** 2 +
    Math.cos(y * rad) * Math.cos(lat * rad) * Math.sin((lon - x) * rad / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(a))
}

export function isPark(place: Place) {
  const name = place.name.trim()
  if (/售票|检票|停车|出入口|入口|出口|广场|公厕|服务中心|游客中心|公交站|地铁站|[东西南北正大侧]门|\d+号门|码头|便利店|咖啡|餐厅/.test(name)) return false
  const code = String(place.typecode ?? '').trim()
  if (code && !code.split('|').includes('110101')) return false
  const parkType = String(place.type ?? '').split('|').some(t => t.split(';').at(-1) === '公园')
  if (place.type && !parkType && !code) return false
  return (parkType || !!code || /公园$/.test(name)) && !/公园[-·]/.test(name)
}

export function nearbyPlaces(places: Place[], center: Center, type: string, term = '') {
  return places.flatMap(place => {
    if (type === '110101' && !isPark(place)) return []
    if (term && !matchesDish(place, term)) return []
    const distance = meters(center.point, pointOf(place.location))
    if (!Number.isFinite(distance) || distance > RADIUS) return []
    return [{ ...place, distanceMeters: Math.round(distance) }]
  }).sort((a, b) => a.distanceMeters - b.distanceMeters)
}

// Keep price-unknown candidates separate from known affordable restaurants.
export function rankRestaurants(rows: RestaurantDetail[], center: Center, term: string, limit: number, noSpicy: boolean) {
  let above = 0
  const matches = rows.flatMap(row => {
    const distance = meters(center.point, row.point)
    if (!Number.isFinite(distance) || distance > RADIUS || !matchesDish(row, term)) return []
    if (noSpicy && /辣|麻婆|川菜|川味|川香|川渝|湘菜|重庆火锅|麻椒|藤椒/.test(row.name + row.type)) return []
    if (row.cost !== null && row.cost > limit) { above++; return [] }
    return [{ ...row, distanceMeters: Math.round(distance) }]
  }).sort((a, b) => Number(a.cost === null) - Number(b.cost === null) ||
    a.distanceMeters - b.distanceMeters || (b.rating ?? 0) - (a.rating ?? 0))
  return { matches, above }
}
