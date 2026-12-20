import type { District, MapSDK, Place, SearchResult } from './amap'
import { CATEGORIES, isPark, nearbyPlaces, RADIUS, searchCenter, type Center } from './nearby.ts'

const aliases = [
  ['餐饮', '餐厅', '美食', '饭馆', '饭店', '餐馆', '吃饭', '吃的'],
  ['咖啡茶饮', '茶饮'],
  ['公园', '公园散步', '城市公园', '附近公园', '散步公园', '社区公园', 'parks', 'park'],
  ['运动场馆', '体育场馆'],
]
const localTerms = new Set(('咖啡 咖啡店 咖啡馆 奶茶 奶茶店 茶馆 茶室 早餐 午餐 晚餐 早餐店 小吃 面馆 火锅 烧烤 素食 快餐 汉堡 川菜 中餐 西餐 ' +
  '便利店 超市 商场 酒店 宾馆 学校 幼儿园 小学 中学 初中 高中 大学 医院 药店 银行 地铁站 公交站 加油站 停车场 厕所 公厕 图书馆 书店 电影院 ' +
  '健身 健身房 运动 体育馆 体育场 羽毛球馆 游泳馆 篮球场 景点 广场 步道 绿地 散步 休闲 coffee').split(' '))
const provinces = '北京 天津 河北 山西 内蒙古 辽宁 吉林 黑龙江 上海 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 广西 海南 重庆 四川 贵州 云南 西藏 陕西 甘肃 青海 宁夏 新疆 台湾 香港 澳门'.split(' ')
const suffix = /(?:特别行政区|壮族自治区|维吾尔自治区|回族自治区|自治区|自治州|自治县|地区|省|市|区|县|盟|旗)$/
const shortName = (name: string) => name.replace(suffix, '')

export function queryIntent(input: string) {
  const term = input.trim()
  const compact = term.replace(/\s+/g, '').toLowerCase()
  const local = compact.replace(/^(?:找一下|找|搜索|推荐|去)/, '')
    .replace(/^(?:我家|我|这里)?(?:附近|周边|周围|最近)的?/, '')
    .replace(/(?:在哪儿?|有哪些|推荐|在哪里|怎么走|附近|周边|[?？])+$/, '')
  const index = CATEGORIES.findIndex((c, i) => c.label === local || aliases[i]?.includes(local))
  if (index >= 0) return { kind: 'category' as const, index }
  if (localTerms.has(local) || /^(我家|我|这里)?(附近|周边|周围)/.test(compact)) {
    return { kind: 'local' as const, term: local || term }
  }
  const regionOnly = provinces.includes(shortName(compact)) || (suffix.test(compact) && !/(小区|景区|园区|校区|超市|社区)$/.test(compact))
  if (regionOnly || /^[\u4e00-\u9fff]{2,4}$/.test(compact)) {
    return { kind: 'district' as const, term: compact, regionOnly }
  }
  return { kind: 'place' as const, term }
}

export function inDistrict(code: unknown, region: District) {
  const length = region.level === 'province' ? 2 : region.level === 'city' ? 4 : 6
  return /^\d{6}$/.test(String(code)) && String(code).startsWith(String(region.adcode).slice(0, length))
}

function validDistrict(item: District) {
  return !!item && typeof item.name === 'string' && !!item.name &&
    ['province', 'city', 'district'].includes(item.level) && /^\d{6}$/.test(String(item.adcode))
}

export function districtCandidates(term: string, data: District[]) {
  const choices = new Map<string, District>()
  for (const item of data) {
    if (!validDistrict(item) || !(item.name === term || shortName(item.name) === term)) continue
    if (provinces.includes(term) && item.level !== 'province') continue
    choices.set(String(item.adcode), item)
    for (const child of Array.isArray(item.districtList) ? item.districtList : []) {
      if (validDistrict(child) && child.level !== item.level && inDistrict(child.adcode, item)) {
        choices.set(String(child.adcode), child)
      }
    }
  }
  return [...choices.values()]
}

export function lookupDistricts(api: Pick<MapSDK, 'DistrictSearch'>, term: string, signal: AbortSignal): Promise<District[]> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('district lookup interrupted'))
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    const service = new api.DistrictSearch({ subdistrict: 1, extensions: 'base' })
    service.search(term, (status, result) => {
      signal.removeEventListener('abort', abort)
      if (signal.aborted) return
      if (status === 'no_data') resolve([])
      else if (status !== 'complete' || !Array.isArray(result?.districtList)) reject(new Error('district lookup failed'))
      else resolve(districtCandidates(term, result.districtList))
    })
  })
}

// A zoom level alone is not user intent. Only accept a map center after a drag.
export function searchScope(anchor: Center | null, region: District | null, dragged: boolean,
  map: Pick<AMap.Map, 'getZoom' | 'getCenter'>, moving: boolean) {
  if (anchor) return { center: anchor, region: null }
  if (region) return { center: null, region }
  return { center: dragged ? searchCenter(null, map, moving) : null, region: null }
}

// Panning is only browsing. Only “搜索此区域” may replace a selected origin with the viewport.
export function nearbyScope(anchor: Center | null, region: District | null, choosingRegion: boolean,
  useViewport: boolean, map: Pick<AMap.Map, 'getZoom' | 'getCenter'>, moving: boolean) {
  const scope = searchScope(useViewport ? null : anchor, useViewport ? null : region, useViewport, map, moving)
  if (scope.center) return { kind: 'center' as const, center: scope.center }
  if (scope.region) return { kind: 'region' as const, region: scope.region }
  if (useViewport) return { kind: 'zoom' as const }
  return choosingRegion ? { kind: 'choose' as const } : { kind: 'locate' as const }
}

export function districtPlaces(places: Place[], region: District, type?: string) {
  return places.filter(p => inDistrict(p.adcode, region) && (type !== '110101' || isPark(p)))
}

type PlaceRequest = {
  kind: 'category' | 'keyword' | 'address'
  term: string
  category: number
  center: Center | null
  district: District | null
}

const compactName = (name: string) => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

// A school name in an address, a car park or a project office is not the school.
function nameRank(name: string, query: string) {
  if (name === query) return 0
  if (/(?:小学|中学|幼儿园|大学)$/.test(query)) {
    const campus = name.replace(/(?:\([^()]*校区\)|[-·]?[东西南北新老]校区)$/, '')
    const school = campus.replace(/([中小]学)校$/, '$1')
    if (school.endsWith(query)) return 1
    if (school.replace(/[县市区](?=[中小]学$)/, '').endsWith(query)) return 2
    return Infinity
  }
  return name.endsWith(query) ? 1 : name.includes(query) ? 2 : 3
}

export function placeResults(raw: Place[], request: PlaceRequest) {
  const { kind, term, center, district, category } = request
  const type = kind === 'category' ? CATEGORIES[category].type : ''
  const scoped = center ? nearbyPlaces(raw, center, type)
    : district ? districtPlaces(raw, district, type) : raw
  const query = compactName(term)
  const byName = kind !== 'category' && !!query && queryIntent(term).kind !== 'local'
  // Stable ties preserve nearby distance or the provider's order. Limit only after ranking.
  const ranked = byName ? scoped.map(place => ({ place, rank: nameRank(compactName(place.name), query) }))
    .filter(item => Number.isFinite(item.rank))
    .sort((a, b) => a.rank - b.rank)
    .map(item => item.place) : scoped
  return { places: ranked.slice(0, 10), byName }
}

// Keep all nationwide POI lookups behind the explicit landmark path.
// An empty nearby or regional result never retries with a broader scope.
export function requestPlaces(api: Pick<MapSDK, 'LngLat' | 'PlaceSearch'>, request: PlaceRequest,
  callback: (status: string, result: SearchResult) => void) {
  const { kind, term, center, district, category } = request
  if (!center && !district && kind !== 'address') return false
  if (kind === 'address') {
    const intent = queryIntent(term)
    if (intent.kind === 'category' || intent.kind === 'local' || (intent.kind === 'district' && intent.regionOnly)) return false
  }
  const service = new api.PlaceSearch({
    pageSize: 25,
    // Base POIs omit administrative codes, so scoped results cannot be verified without this.
    ...(!center ? { extensions: 'all' } : {}),
    ...(district ? { city: String(district.adcode), citylimit: true } : {}),
    ...(kind === 'category' ? { type: CATEGORIES[category].type } : {}),
  })
  if (center) service.searchNearBy(term, new api.LngLat(...center.point), RADIUS, callback)
  else service.search(term, callback)
  return true
}
