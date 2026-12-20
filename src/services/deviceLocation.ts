import type { Center } from './nearby'
import type { MapSDK } from './amap'

export const MAX_ERROR_METERS = 500
export type LocationPreview = Center & { accuracy: number }
type Geo = Pick<Geolocation, 'getCurrentPosition'>
type Converter = Pick<MapSDK, 'convertFrom'>

function valid(lng: number, lat: number) {
  return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 && (lng !== 0 || lat !== 0)
}

// Map clicks need no conversion and have no device accuracy estimate.
export function manualPreview(point: [number, number]): Center | null {
  return valid(...point) ? { name: '手动选点', point, manual: true } : null
}

export class LocationError extends Error {
  readonly canRetryStandard: boolean

  constructor(message: string, canRetryStandard = false) {
    super(message)
    this.canRetryStandard = canRetryStandard
  }
}

type LocationOptions = {
  secure?: boolean
  policy?: { allowsFeature(name: string): boolean }
  permissions?: Pick<Permissions, 'query'>
  macOS?: boolean
  highAccuracy?: boolean
  onProgress?: (message: string) => void
}

// A site grant cannot tell us whether the OS allows the host app to locate.
const macHelp = '请在「系统设置 → 隐私与安全 → 定位服务」检查打开网页的应用。若在 ChatGPT 内打开，请检查 ChatGPT。'
const hostHelp = '请检查系统定位服务是否允许当前浏览器或打开网页的应用定位，也可改用独立浏览器。'
const conversionError = '无法将定位转换为高德坐标，请重试或搜索附近地标。'

// PermissionStatus is advisory. Some browsers never expose a one-time grant.
// Start the native request in the click handler even if query() hangs or throws.
function observePermission(permissions: LocationOptions['permissions'], update: (state: PermissionState) => void) {
  let active = true
  let status: PermissionStatus | undefined
  const changed = () => { if (active && status) update(status.state) }
  try {
    permissions?.query({ name: 'geolocation' }).then(result => {
      if (!active) return
      status = result
      status.addEventListener?.('change', changed)
      changed()
    }).catch(() => { /* The native callback still works without Permissions API. */ })
  } catch { /* Unsupported permission descriptor. */ }
  return () => {
    active = false
    status?.removeEventListener?.('change', changed)
  }
}

// Only raw browser fixes go through this conversion. AMap POIs and map centers
// already use GCJ-02. Never promote a coarse IP/city fallback to a device fix.
export function deviceLocation(geo: Geo | undefined, api: Converter, signal: AbortSignal,
  { secure, policy, permissions, macOS, highAccuracy = true, onProgress }: LocationOptions = {},
): Promise<LocationPreview> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) throw new LocationError('已取消定位。')
    if (secure === false) throw new LocationError('当前页面不是安全上下文，请使用 HTTPS 或本机预览。')
    if (policy?.allowsFeature?.('geolocation') === false) throw new LocationError('页面策略禁止定位，请在独立浏览器窗口打开或搜索地标。')
    if (!geo?.getCurrentPosition) throw new LocationError('浏览器不支持定位，请搜索附近地标。')

    const help = macOS ? macHelp : hostHelp
    const denied = '定位权限被拒绝，请检查网站权限。' + help
    const unavailable = '设备未能获取位置。' + help
    let stage: 'waiting' | 'granted' | 'converting' | 'done' = 'waiting'
    let timer: ReturnType<typeof setTimeout>
    const stop = () => {
      stage = 'done'
      clearTimeout(timer)
      stopObserving()
      signal.removeEventListener('abort', cancel)
    }
    const fail = (message: string, retry = false) => {
      if (stage === 'done') return
      stop()
      reject(new LocationError(message, retry && highAccuracy))
    }
    const cancel = () => fail('已取消定位。')
    const stopObserving = observePermission(permissions, state => {
      if (stage === 'done' || stage === 'converting') return
      if (state === 'denied') { fail(denied); return }
      if (state === 'granted' && stage === 'waiting') {
        stage = 'granted'
        clearTimeout(timer)
        timer = setTimeout(() => fail('已获网站授权，但浏览器未返回位置。' + help, true), 25000)
        onProgress?.('网站已获授权，正在等待设备定位…')
      }
    })
    signal.addEventListener('abort', cancel, { once: true })
    // Native timeout excludes the permission prompt. Keep a separate guard for
    // embedded browsers that never notify permission changes or call back.
    timer = setTimeout(() => fail('浏览器未返回定位结果，请确认授权弹窗。' + help), 60000)
    onProgress?.('正在请求位置。如有弹窗，请确认定位权限…')
    try {
      geo.getCurrentPosition(position => {
        if (stage === 'done' || stage === 'converting') return
        if (!position?.coords) { fail(unavailable, true); return }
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
        stage = 'converting'
        clearTimeout(timer)
        timer = setTimeout(() => fail('已获取设备位置，但高德转换超时。请检查网络或搜索地标。'), 10000)
        onProgress?.('已获取设备位置，正在转换为高德地图位置…')
        try {
          api.convertFrom([longitude, latitude], 'gps', (status: string, result?: { locations?: AMap.LngLat[] }) => {
            if (stage !== 'converting') return
            const loc = result?.locations?.[0]
            if (status !== 'complete' || !loc) { fail(conversionError); return }
            try {
              const point: [number, number] = [loc.getLng(), loc.getLat()]
              if (!valid(...point) || Math.abs(point[0] - longitude) > 0.02 || Math.abs(point[1] - latitude) > 0.02) {
                fail(conversionError)
                return
              }
              stop()
              resolve({ name: '我的位置', point, accuracy: Math.ceil(accuracy) })
            } catch { fail(conversionError) }
          })
        } catch { fail(conversionError) }
      }, error => {
        if (stage === 'done' || stage === 'converting') return
        const granted = stage === 'granted'
        if (error.code === 1) fail(granted ? '网站已获授权，但定位权限被拒绝。' + help : denied)
        else if (error.code === 3) fail((granted ? '网站已获授权，但设备定位超时。' : '设备定位超时。') + help, true)
        else fail(unavailable, true)
      }, { enableHighAccuracy: highAccuracy, maximumAge: 0, timeout: 20000 })
    } catch { fail('浏览器无法使用定位。' + help) }
  })
}
