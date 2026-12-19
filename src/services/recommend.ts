import type { RestaurantDetail } from '../data/dining'
import type { MapSDK, Place } from './amap'
import { rankRestaurants, type Center } from './nearby'

export async function recommend(api: MapSDK, center: Center, term: string, limit: number, noSpicy: boolean, signal: AbortSignal) {
  const response = await fetch('/api/maps/restaurants', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ point: center.point, term }), signal,
  })
  if (!response.ok) {
    if (response.status === 503) throw new Error('本机尚未配置高德 MCP，请检查服务端 Key。')
    if (response.status === 429) throw new Error('餐厅请求较多，请稍后重试。')
    if (response.status === 504) throw new Error('高德 MCP 查询超时，请重试。')
    throw new Error('高德 MCP 查询失败，请检查网络或服务额度。')
  }
  const data: { restaurants: RestaurantDetail[]; partial: boolean } = await response.json()
  const { matches, above } = rankRestaurants(data.restaurants, center, term, limit, noSpicy)
  const places: Place[] = matches.map(row => ({
    id: row.id, name: row.name, address: row.address, type: row.type,
    distanceMeters: row.distanceMeters, location: new api.LngLat(...row.point), restaurant: row,
  }))
  const unknown = matches.filter(r => r.cost === null).length
  const summary = [
    matches.length ? `人均 ¥${limit} 内 ${matches.length - unknown} 家` : '暂无匹配餐厅，试试其他区域',
    unknown && `待核价 ${unknown} 家`,
    above && `已排除超预算 ${above} 家`,
    data.partial && '部分详情获取失败',
  ].filter(Boolean).join(' · ')
  return { places, summary }
}
