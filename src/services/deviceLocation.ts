import type { Center } from './nearby'
import type { MapSDK } from './amap'

export const MAX_ERROR_METERS = 500
export type LocationPreview = Center & { accuracy: number }
type Geo = Pick<Geolocation, 'getCurrentPosition'>
type Converter = Pick<MapSDK, 'convertFrom'>

function valid(lng: number, lat: number) {
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 && (lng !== 0 || lat !== 0)
}

// Only raw browser fixes go through this conversion. AMap POIs and map centers
// already use GCJ-02. Never promote a coarse IP/city fallback to a device fix.
export function deviceLocation(geo: Geo | undefined, api: Converter, signal: AbortSignal): Promise<LocationPreview> {
  return new Promise((resolve, reject) => {
    if (!geo) { reject(new Error('浏览器不支持定位，请搜索附近地标。')); return }
    if (signal.aborted) { reject(signal.reason); return }
    let done = false
    const stop = () => {
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    const fail = (message: string) => {
      if (done) return
      stop()
      reject(new Error(message))
    }
    const cancel = () => fail('已取消定位。')
    const expired = '定位超时，请重试或搜索附近地标。'
    const conversionError = '无法将定位转换为高德坐标，请重试或搜索附近地标。'
    const timer = setTimeout(() => fail(expired), 16000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      geo.getCurrentPosition(position => {
        if (done) return
        const { longitude, latitude, accuracy } = position.coords
        if (!valid(longitude, latitude) || !Number.isFinite(accuracy) || accuracy <= 0) {
          fail('定位坐标或精度无效，请手动搜索附近地标。')
          return
        }
        if (accuracy > MAX_ERROR_METERS) {
          fail(`定位误差约 ${Math.ceil(accuracy)} 米，未采用。请搜索附近地标或重试。`)
          return
        }
        if (!Number.isFinite(position.timestamp) || Math.abs(Date.now() - position.timestamp) > 30000) {
          fail('定位结果已过期，请重新定位。')
          return
        }
        try {
          api.convertFrom([longitude, latitude], 'gps', (status: string, result?: { locations?: AMap.LngLat[] }) => {
            if (done) return
            const loc = result?.locations?.[0]
            if (status !== 'complete' || !loc || typeof loc.getLng !== 'function' || typeof loc.getLat !== 'function') {
              fail(conversionError)
              return
            }
            const point: [number, number] = [loc.getLng(), loc.getLat()]
            if (!valid(...point) || Math.abs(point[0] - longitude) > 0.02 || Math.abs(point[1] - latitude) > 0.02) {
              fail(conversionError)
              return
            }
            stop()
            resolve({ name: '我的位置', point, accuracy: Math.ceil(accuracy) })
          })
        } catch { fail(conversionError) }
      }, error => {
        fail(error.code === 1 ? '定位权限被拒绝，请允许浏览器定位或搜索附近地标。'
          : error.code === 3 ? expired : '设备未能获取位置，请搜索地标或稍后重试。')
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 })
    } catch { fail('浏览器无法使用定位，请搜索附近地标。') }
  })
}
