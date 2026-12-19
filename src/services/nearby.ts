import type { Place } from './amap'

export const RADIUS = 1500
export const CATEGORIES = [
  { label: '全部餐饮', type: '050000', icon: 'food' },
  { label: '咖啡茶饮', type: '050500|050600|050700', icon: 'cup' },
  { label: '公园散步', type: '110101', icon: 'tree' },
  { label: '运动场馆', type: '080100', icon: 'sport' },
] as const

export type Center = { name: string; point: [number, number] }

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

// AMap keyword search can include unrelated businesses. Use public POI names and
// categories as relevance signals, never as evidence of pricing or ingredients.
const related: Record<string, RegExp> = {
  素食: /素食|素斋|素面|素味|素菜|蔬食|素膳|斋菜|vegan|vegetarian/i,
  拌面: /拌面|面馆|面店|面庄|面条|面食|面家|面坊/,
  牛肉面: /牛肉面|拉面|牛腩面|面馆/,
  面馆: /面馆|面食|面店|拉面|面条|面家|面庄/,
  轻食: /轻食|沙拉|salad/i,
  盖饭: /盖饭|盖浇|快餐|便当|小碗菜/,
  便当: /便当|简餐|快餐|盒饭/,
  川菜: /川菜|四川|川味|川渝|川香/,
  汉堡: /汉堡|burger|麦当劳|肯德基/i,
  小笼包: /小笼|包子|点心/,
  豆浆: /豆浆|早餐|早饭|油条/,
  三明治: /三明治|三文治|sandwich|赛百味/i,
}

export function matchesDish(place: Place, term: string) {
  const description = [place.name, place.type].join(' ')
  return related[term]?.test(description) ?? description.includes(term)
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
