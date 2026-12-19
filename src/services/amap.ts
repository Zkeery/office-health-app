import type { Restaurant } from '../data/dining'
import AMapLoader from '@amap/amap-jsapi-loader'
import type {} from '@amap/amap-jsapi-types'

export interface Place {
  id: string
  name: string
  address: string
  adcode?: string
  pname?: string
  cityname?: string
  adname?: string
  type?: string
  typecode?: string
  distanceMeters?: number
  restaurant?: Restaurant
  location: AMap.LngLat
}
export interface SearchResult { poiList?: { pois?: Place[] } }
interface PlaceSearch {
  search: (keyword: string, callback: (status: string, result: SearchResult) => void) => void
  searchNearBy: (keyword: string, center: AMap.LngLat, radius: number, callback: (status: string, result: SearchResult) => void) => void
}
export interface District {
  name: string
  level: 'province' | 'city' | 'district'
  adcode: string
  center?: AMap.LngLat
  districtList?: District[]
}
export type MapSDK = typeof AMap & {
  Scale: new () => AMap.Control
  ToolBar: new () => AMap.Control
  PlaceSearch: new (options: { pageSize: number; type?: string; extensions?: string; city?: string; citylimit?: boolean }) => PlaceSearch
  DistrictSearch: new (options: { subdistrict: number; extensions: 'base' }) => {
    search: (keyword: string, callback: (status: string, result?: { districtList?: District[] }) => void) => void
  }
}

declare global {
  interface Window { _AMapSecurityConfig?: { serviceHost: string } }
}

export class MapSetupRequired extends Error {}
export class MapLoadTimeout extends Error {}
export const MAP_TIMEOUT_MS = 20000
let loading: Promise<MapSDK> | undefined

// The installed loader also caches pending and failed loads internally.
// Its runtime exports reset(), although its bundled declarations only include load().
const loader = AMapLoader as typeof AMapLoader & { reset: () => void }

async function loadSDK(key: string, timeoutMs: number): Promise<MapSDK> {
  let timer: number | undefined
  try {
    return await Promise.race([
      loader.load({ key, version: '2.0', plugins: ['AMap.Scale', 'AMap.ToolBar', 'AMap.PlaceSearch', 'AMap.DistrictSearch'] }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new MapLoadTimeout()), timeoutMs)
      }),
    ])
  } catch (error) {
    loader.reset()
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

export function loadMap(): Promise<MapSDK> {
  if (!loading) loading = (async () => {
    const start = Date.now()
    const response = await fetch('/api/maps/config', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error('地图配置服务暂不可用，请稍后重试。')
    const config = await response.json() as { configured?: boolean; key?: string }
    if (!config.configured || !config.key) throw new MapSetupRequired('地图尚未完成配置')
    window._AMapSecurityConfig = { serviceHost: `${window.location.origin}/_AMapService` }
    return loadSDK(config.key, Math.max(0, MAP_TIMEOUT_MS - (Date.now() - start)))
  })().catch(error => { loading = undefined; throw error })
  return loading
}

export function normalizePlaces(result: SearchResult): Place[] {
  return (result?.poiList?.pois ?? []).filter(place => place && typeof place.id === 'string' && typeof place.name === 'string' && place.location)
    .map(place => ({ ...place, address: typeof place.address === 'string' ? place.address : '' }))
}
