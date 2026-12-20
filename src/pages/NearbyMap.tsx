import { deviceLocation, LocationError, manualPreview, type LocationPreview } from '../services/deviceLocation'
import { CenterPin } from './CenterPin'
import { MapSheet } from './MapSheet'
import type { PanelMode } from '../services/panelGesture'
import type { Restaurant } from '../data/dining'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppContext'
import { mealProfile, parseDiet, planIssues, todayISO } from '../data/meals'
import { mealLimit, resolveMealSearch } from '../data/mealSearch'
import { recommend } from '../services/recommend'
import { lookupDistricts, nearbyScope, placeResults, queryIntent, requestPlaces } from '../services/mapQuery'
import { CATEGORIES, pointOf, RADIUS, type Center } from '../services/nearby'
import { loadMap, MAP_TIMEOUT_MS, MapLoadTimeout, MapSetupRequired, normalizePlaces, type MapSDK, type Place, type District } from '../services/amap'

type SearchKind = 'address' | 'dish' | 'category' | 'keyword'
type NearbyTask = { kind: Exclude<SearchKind, 'address'>; category: number; term: string }
const range = RADIUS / 1000 + ' 公里'
type MealSearch = ReturnType<typeof resolveMealSearch>

function MapIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    map: 'm3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3Z M9 2v17 M15 5v17',
    food: 'M4 2v7h6V2 M7 2v20 M18 2c-4 4-4 10 0 10h2V2 M20 12v10',
    cup: 'M3 5h14v10a6 6 0 0 1-12 0V5 M17 7h2a3 3 0 1 1 0 6h-2 M3 22h16',
    tree: 'm12 2-6 8h3l-5 7h16l-5-7h3Z M12 17v5',
    sport: 'm5 3-2 2 16 16 2-2 M3 9l6-6 M15 21l6-6 M8 16l8-8',
    locate: 'M12 1v4 M12 19v4 M1 12h4 M19 12h4 M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  }
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.pin} /></svg>
}

export function NearbyMap() {
  const { todayMeals, profile: saved } = useApp()
  const profile = mealProfile(saved, todayMeals)
  const { search } = useLocation()
  const valid = todayMeals && profile && !planIssues(todayMeals, profile.dailyBudget, profile.dietaryNotes).length
  const meal = valid ? resolveMealSearch(search, todayMeals, todayISO(), profile.dietaryNotes) : null
  const limit = meal && valid ? mealLimit(todayMeals, meal.slot, profile.dailyBudget) : 0
  const expired = !meal && new URLSearchParams(search).has('meal')
  return <MapView key={meal ? [meal.day, meal.slot, meal.meal.id, limit, profile?.dietaryNotes].join(':') : 'plain'} limit={limit} meal={meal} expired={expired} />
}

function MapView({ meal, expired, limit }: { limit: number; meal: MealSearch; expired: boolean }) {
  const { todayMeals, profile: saved, chooseRestaurant } = useApp()
  const profile = mealProfile(saved, todayMeals)
  const pinned = useRef<Center | null>(null)
  const moving = useRef(false)
  const dragged = useRef(false)
  const [region, setRegion] = useState<District | null>(null)
  const [districts, setDistricts] = useState<District[]>([])
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<LocationPreview | Center | null>(null)
  const [committed, setCommitted] = useState<Center | LocationPreview | null>(null)
  const centerName = committed?.name ?? ''
  const accuracy = committed && 'accuracy' in committed ? committed.accuracy : null
  const resumeTask = useRef<NearbyTask | null>(null)
  const reviewing = useRef(false)
  const [kind, setKind] = useState<SearchKind>('address')
  const results = useRef<HTMLElement>(null)
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<AMap.Map | null>(null)
  const sdk = useRef<MapSDK | null>(null)
  const markers = useRef<AMap.Marker[]>([])
  const pending = useRef<{ id: number; timer?: number; controller?: AbortController }>({ id: 0 })
  const [category, setCategory] = useState(0)
  const [resultLabel, setResultLabel] = useState('等待搜索')
  const [selected, setSelected] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'setup' | 'error'>('loading')
  const [message, setMessage] = useState('')
  const [keyword, setKeyword] = useState('')
  const [locationAction, setLocationAction] = useState<'cancel' | 'retry' | 'manual' | null>(null)
  const locating = locationAction === 'cancel'
  const [panelMode, setPanelMode] = useState<PanelMode>('auto')
  const collapsed = panelMode === 'closed'
  const [busy, setBusy] = useState(false)
  const [places, setPlaces] = useState<Place[]>([])

  useEffect(() => {
    let cancelled = false
    let instance: AMap.Map | null = null
    const requests = pending.current
    const timeoutMessage = '地图加载超时，请检查网络与高德配置后重试。'
    let timeout: number | undefined
    loadMap().then(AMap => {
      if (cancelled || !container.current) return
      // A slow SDK download must not consume the map instance’s own ready timeout.
      timeout = window.setTimeout(() => {
        if (cancelled) return
        cancelled = true
        setState('error')
        setMessage(timeoutMessage)
      }, MAP_TIMEOUT_MS)
      sdk.current = AMap
      instance = new AMap.Map(container.current, { zoom: 4, center: [104.1, 35.8], viewMode: '2D', animateEnable: false })
      map.current = instance
      instance.addControl(new AMap.Scale())
      instance.on('movestart', () => { moving.current = true })
      instance.on('moveend', () => { moving.current = false })
      instance.on('click', (event: { lnglat?: AMap.LngLat }) => {
        if (cancelled || !reviewing.current || !event.lnglat) return
        const point = manualPreview(pointOf(event.lnglat))
        if (!point) return
        setPreview(point)
      })
      instance.on('dragstart', () => {
        if (reviewing.current) return
        dragged.current = true
      })
      instance.on('complete', () => {
        if (!cancelled) {
          window.clearTimeout(timeout)
          setState('ready')
          setMessage('')
        }
      })
    }).catch(error => {
      if (cancelled) return
      window.clearTimeout(timeout)
      setState(error instanceof MapSetupRequired ? 'setup' : 'error')
      if (error instanceof MapSetupRequired) setMessage('高德地图尚未配置，暂时无法加载真实地图与地点。')
      else if (error instanceof MapLoadTimeout) setMessage(timeoutMessage)
      else setMessage('地图暂时连不上，请稍后重试。')
    })
    return () => {
      cancelled = true
      requests.id++
      window.clearTimeout(timeout)
      requests.controller?.abort()
      window.clearTimeout(requests.timer)
      instance?.destroy()
      map.current = null
      sdk.current = null
      markers.current = []
    }
  }, [attempt])

  function clearResults() {
    setLocationAction(null)
    results.current?.scrollTo(0, 0)
    setPlaces([])
    setDistricts([])
    setSelected('')
    setResultLabel('等待搜索')
    setRestaurant(null)
    if (markers.current.length) map.current?.remove(markers.current)
    markers.current = []
  }

  function focus(center: Center | LocationPreview) {
    pinned.current = center
    setCommitted(center)
    dragged.current = false
    setRegion(null)
    map.current?.setZoomAndCenter(16, center.point, true)
  }

  function changeLocation() {
    reviewing.current = false
    resumeTask.current = null
    setCommitted(null)
    setKind('address')
    pinned.current = null
    dragged.current = false
    setRegion(null)
    clearResults()
    setPreview(null)
    setKeyword('')
    setMessage('')
    map.current?.setZoomAndCenter(4, [104.1, 35.8], true)
    input.current?.focus()
  }

  function searchLandmark() {
    if (centerName || dragged.current) { changeLocation(); return }
    setLocationAction(null)
    setMessage('')
    input.current?.focus()
    input.current?.select()
  }

  function adjustPosition(point?: Center) {
    if (!committed || busy) return
    if (!reviewing.current && markers.current.length) map.current?.remove(markers.current)
    reviewing.current = true
    setPanelMode('auto')
    results.current?.scrollTo(0, 0)
    setPreview(point ?? committed)
    if (!point) map.current?.setZoomAndCenter(16, committed.point, true)
  }

  function cancelAdjustment() {
    if (!committed || !reviewing.current) return
    reviewing.current = false
    setPreview(null)
    if (markers.current.length) map.current?.add(markers.current)
    map.current?.setZoomAndCenter(places.length ? 14 : 16, committed.point, true)
  }

  function applyPosition(center: Center | LocationPreview, task: NearbyTask | null) {
    reviewing.current = false
    focus(center)
    setPreview(null)
    clearResults()
    if (task) search(task.kind, task.category, task.term)
    else setMessage('')
  }

  async function locate(highAccuracy = true, task: NearbyTask | null = meal
    ? { kind: 'dish', category: 0, term: meal.term }
    : kind === 'category' ? { kind, category, term: '' } : null) {
    const instance = map.current
    const api = sdk.current
    if (!api || !instance || busy || preview) return
    resumeTask.current = task
    const id = ++pending.current.id
    const controller = new AbortController()
    pending.current.controller?.abort()
    pending.current.controller = controller
    setBusy(true)
    setPanelMode('auto')
    setLocationAction('cancel')
    try {
      type Policy = { allowsFeature(name: string): boolean }
      const page = document as Document & { permissionsPolicy?: Policy; featurePolicy?: Policy }
      const fix = await deviceLocation(navigator.geolocation, api, controller.signal, {
        secure: window.isSecureContext,
        policy: page.permissionsPolicy ?? page.featurePolicy,
        permissions: navigator.permissions,
        // Only tailor the help text. iPadOS may report a desktop Mac user agent.
        macOS: navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints < 2,
        highAccuracy,
        onProgress: setMessage,
      })
      if (pending.current.id !== id || map.current !== instance) return
      setKeyword(task?.kind === 'keyword' ? task.term : '')
      if (!task) setKind('address')
      applyPosition(fix, task)
    } catch (error) {
      if (pending.current.id !== id || map.current !== instance) return
      if (controller.signal.aborted) {
        setLocationAction(null)
        setMessage('')
        return
      }
      const reason = error instanceof LocationError ? error.message : '无法定位，请搜索地标。'
      if (pinned.current && 'accuracy' in pinned.current) {
        pinned.current = null
        setCommitted(null)
        clearResults()
      }
      setLocationAction(error instanceof LocationError && error.canRetryStandard ? 'retry' : 'manual')
      setMessage(reason + (pinned.current || region ? ' 仍使用已选范围。' : ''))
    } finally {
      if (pending.current.id === id && map.current === instance) setBusy(false)
    }
  }

  function selectPlace(place: Place, kind: SearchKind) {
    if (!map.current || !sdk.current || busy || reviewing.current) return
    const point = pointOf(place.location)
    setPanelMode('auto')
    setSelected(place.id)
    if (kind === 'address' || (region && !pinned.current)) {
      focus({ name: place.name, point })
      setKeyword('')
      if (meal) search('dish')
      else setMessage('')
    } else {
      // Previewing a result must not silently change the next query's origin.
      map.current.setZoomAndCenter(16, point, true)
      if (meal && kind === 'dish' && place.restaurant) setRestaurant(place.restaurant)
    }
  }

  function chooseDistrict(item: District) {
    if (busy) return
    pinned.current = null
    setCommitted(null)
    resumeTask.current = null
    dragged.current = false
    clearResults()
    setRegion(item)
    setKeyword('')
    setKind('address')
    setMessage(meal ? '已选区域，请再搜索并选择附近地标，才能推荐餐厅。' : '')
    const center = item.center
    if (center && typeof center.getLng === 'function' && typeof center.getLat === 'function') {
      map.current?.setZoomAndCenter({ province: 7, city: 10, district: 12 }[item.level], center, true)
    }
    input.current?.focus()
  }

  async function submitSearch() {
    const api = sdk.current
    if (!api || busy || preview) return
    setPanelMode('auto')
    const query = queryIntent(keyword)
    if (query.kind === 'category') return search('category', query.index)
    if (query.kind === 'local') return search('keyword', 0, query.term)
    if (query.kind === 'district') {
      const id = ++pending.current.id
      const controller = new AbortController()
      pending.current.controller?.abort()
      pending.current.controller = controller
      clearResults()
      setBusy(true)
      setMessage('正在查询行政区…')
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
        const choices = await lookupDistricts(api, query.term, signal)
        if (pending.current.id !== id) return
        setBusy(false)
        if (choices.length || query.regionOnly) {
          setDistricts(choices)
          setResultLabel('行政区候选')
          setMessage(choices.length ? '请选择要搜索的区域，选定后再查分类或具体地标。' : '未找到该行政区，请输入完整省、市或区县名称。')
          return
        }
      } catch {
        if (pending.current.id !== id) return
        setBusy(false)
        setMessage('行政区查询失败，请重试或输入更完整的地标名称。')
        return
      }
    }
    search(centerName ? 'keyword' : 'address')
  }

  function search(kind: SearchKind, nextCategory = category, inputTerm = keyword.trim(), useViewport = false) {
    const instance = map.current
    const api = sdk.current
    if (!api || !instance || busy || reviewing.current) return
    setPanelMode('auto')
    const nearby = kind !== 'address'
    const term = kind === 'dish' ? meal?.term : kind === 'category' ? '' : inputTerm
    if (kind === 'dish' && !term) return
    if ((!nearby || kind === 'keyword') && !term) { setMessage('请输入城市、地址或地点名称。'); return }
    const index = kind === 'category' ? nextCategory : 0
    let center: Center | null = null
    let district = region
    if (kind !== 'address') {
      const task = { kind, category: index, term: term ?? '' }
      const scope = nearbyScope(pinned.current, region, !!districts.length, useViewport, instance, moving.current)
      if (scope.kind === 'locate') { void locate(true, task); return }
      if (scope.kind === 'choose') { setMessage('请先从下方选择区域，再搜索类别。'); return }
      if (scope.kind === 'zoom') {
        setMessage(moving.current ? '地图移动中，请停稳后再搜索。' : '请放大到街区后再搜索此区域。')
        return
      }
      if (scope.kind === 'region' && kind === 'dish') {
        setMessage('请先在所选区域内选择地标，再查附近餐厅。')
        return
      }
      if (scope.kind === 'center') {
        center = scope.center
        district = null
        if (useViewport) focus(center)
      }
      resumeTask.current = task
    } else resumeTask.current = null
    dragged.current = false
    const categoryInfo = CATEGORIES[index]
    const label = kind === 'keyword' ? (district ? '区域匹配地点' : '附近匹配地点') : kind === 'dish' ? term + '相关餐厅' : nearby ? categoryInfo.label : '地点搜索'
    const id = ++pending.current.id
    pending.current.controller?.abort()
    window.clearTimeout(pending.current.timer)
    setCategory(index)
    setKind(kind)
    clearResults()
    setBusy(true)
    const current = () => pending.current.id === id && map.current === instance
    const show = (found: Place[], summary?: string) => {
      if (!current()) return
      setBusy(false)
      setPlaces(found)
      setResultLabel(label)
      setMessage(summary || (!found.length
        ? '未找到匹配地点，请更换关键词或区域。'
        : district ? `选定区域内找到 ${found.length} 个地点，点击可设为搜索中心。`
        : center ? '按直线距离由近到远排列。'
          : meal ? `选一个地点，在附近找“${meal.term}”。` : '全国地标候选，请核对所在城市后选择。'))
      markers.current = found.map((place, i) => {
        const marker = new api.Marker({ position: place.location, title: place.name, content: `<span class="explore-marker">${i + 1}</span>`, offset: new api.Pixel(-18, -18) })
        marker.on('click', () => { if (pending.current.id === id) selectPlace(place, kind) })
        return marker
      })
      if (found.length) {
        instance.add(markers.current)
        // A list of national search results is not a user-selected location.
        if (district) instance.setFitView(markers.current, true)
      }
      if (center) {
        pinned.current = center
        setCommitted(center)
        // Keep the chosen center fixed across category changes and result previews.
        instance.setZoomAndCenter(14, center.point, true)
      }
    }
    if (kind === 'dish') {
      if (!center || !term) { setBusy(false); return }
      setMessage('高德 MCP 正在查找餐厅并核对人均价…')
      const controller = new AbortController()
      pending.current.controller = controller
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(21000)])
      recommend(api, center, term, limit, parseDiet(profile?.dietaryNotes ?? '').noSpicy, signal)
        .then(({ places, summary }) => show(places, summary))
        .catch(error => {
          if (!current()) return
          setBusy(false)
          setMessage(signal.aborted ? '高德 MCP 查询超时，请重试。' :
            error instanceof Error && /^(本机|高德 MCP|餐厅请求)/.test(error.message) ? error.message : '无法获取高德 MCP 数据，请重试。')
        })
      return
    }
    setMessage('正在查询高德地点数据…')
    const timeout = window.setTimeout(() => {
      if (current()) { pending.current.id++; setBusy(false); setMessage('地点查询超时，请重试。') }
    }, 15000)
    pending.current.timer = timeout
    const request = { kind, term: term ?? '', category: index, center, district }
    const callback = (status: string, result: Parameters<typeof normalizePlaces>[0]) => {
      window.clearTimeout(timeout)
      if (!current()) return
      setBusy(false)
      if (status !== 'complete' && status !== 'no_data') { setMessage('高德地点查询失败，请检查权限、额度与网络。'); return }
      const raw = status === 'complete' ? normalizePlaces(result) : []
      const { places, byName } = placeResults(raw, request)
      if (byName && !places.length) {
        show([], center || district ? '当前范围未找到匹配地点，可点“换地点”重新搜索。' : '未找到匹配地点，请补充城市或核对地点全名。')
      } else {
        show(places, byName && center ? '已优先显示名称匹配的地点，同等匹配按距离排序。' : undefined)
      }
    }
    try {
      const started = requestPlaces(api, request, callback)
      if (!started) {
        window.clearTimeout(timeout)
        setBusy(false)
        setMessage('请先选择区域或地标，再查附近。')
      }
    } catch { callback('error', {}) }
  }

  const displayPoint = preview ?? committed
  const adjusted = !!preview && preview !== committed
  const hasPanel = !!(preview || places.length || districts.length || meal || expired || message || locating)
  const panelClass = !hasPanel ? ' map-only' : collapsed ? ' panel-closed' : panelMode === 'expanded' ? ' panel-expanded' : ''
  return <div className={`explore-page${meal || expired ? ' dining-map' : ''}`}
    onKeyDown={event => { if (event.key === 'Escape' && preview) cancelAdjustment() }}>
    <div className={`explore-canvas${panelClass}${preview ? ' position-preview' : ''}${region || !centerName ? ' unpinned' : ''}`}>

      <div className="explore-search-stack">
        <form className="explore-search" onSubmit={event => { event.preventDefault(); void submitSearch() }}>
          {centerName || region || preview
            ? <button type="button" className="explore-search-label" disabled={busy} onClick={preview ? cancelAdjustment : changeLocation}>{preview ? '返回' : '换地点'}</button>
            : <MapIcon name="search" />}
          <input ref={input} aria-label="搜索地点" disabled={!!preview} value={preview ? '' : keyword} onChange={event => setKeyword(event.target.value)} placeholder={preview ? '拖动圆点或点地图选位置' : centerName ? '在' + centerName + '附近搜索' : region ? '在' + region.name + '搜索' : '输入省市、区县或地标'} />
          <button disabled={state !== 'ready' || busy || !!preview} aria-label="搜索地点">{centerName ? '搜附近' : region ? '区域搜' : '搜索'}</button>
        </form>
        <div className="explore-filters" aria-label="地点分类">{CATEGORIES.map((item, index) => <button key={item.label} className={kind === 'category' && category === index ? 'active' : ''} aria-pressed={kind === 'category' && category === index} disabled={state !== 'ready' || busy || !!preview} onClick={() => search('category', index)}><MapIcon name={item.icon} />{item.label}</button>)}</div>
      </div>
      <div className="map-stage">
        <div ref={container} className="explore-map" aria-label="高德地图" />
        {displayPoint && <CenterPin mapRef={map} center={displayPoint} disabled={busy}
          manual={!!displayPoint.manual} editing={!!preview} onEdit={adjustPosition} />}
        {hasPanel && <button className="panel-toggle" type="button" aria-expanded={!collapsed} aria-controls="location-panel"
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'} onClick={() => setPanelMode(collapsed ? 'auto' : 'closed')}>
          <span aria-hidden="true">{collapsed ? '›' : '‹'}</span>
        </button>}
        <button className="explore-search-area" disabled={state !== 'ready' || busy || !!preview} onClick={() => search(meal ? 'dish' : 'category', category, '', dragged.current)}><MapIcon name="search" />{locating ? '正在定位…' : busy ? '正在搜索…' : meal ? '附近找' + meal.term : '搜索此区域'}</button>
        {!preview && selected && centerName && kind !== 'address' && <button className="return-center" type="button" onClick={() => {
          if (pinned.current) map.current?.setZoomAndCenter(15, pinned.current.point, true)
          setSelected('')
          setRestaurant(null)
        }}>回到搜索中心</button>}
        <div className="explore-map-actions">
          <button aria-label="放大地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomIn()}>+</button>
          <button aria-label="缩小地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomOut()}>−</button>
          {preview ? <button aria-label="选点居中" onClick={() => map.current?.setZoomAndCenter(16, preview.point, true)}><MapIcon name="locate" /></button>
            : <button aria-label="定位我的位置" disabled={state !== 'ready' || busy} onClick={() => locate()}><MapIcon name="locate" /></button>}
        </div>
      </div>
      {hasPanel && <MapSheet mode={panelMode} onChange={setPanelMode} results={results}>
        <aside ref={results} hidden={collapsed} id="location-panel" className="explore-results" aria-label="附近地点列表">
          <div className="explore-panel-head">
            {!preview && (meal || districts.length > 0 || places.length > 0) &&
              <h1 className="explore-title">{meal ? '附近餐厅' : districts.length ? '选择区域' : '搜索结果'}</h1>}
            {meal && <div className="dish-context">
              <div><strong>{meal.label} · {meal.meal.name}</strong><Link to={`/meals#meal-${meal.slot}`}>返回餐单 ↗</Link></div>
              <p title={profile?.dietaryNotes}>本餐 ¥{limit} 内 · 日预算 ¥{profile?.dailyBudget} · {profile?.dietaryNotes || '无特殊忌口'}</p>
              <p>高德 MCP 搜“{meal.term}” · 菜品、价格和忌口请核实</p>
            </div>}
            {expired && <Link className="dish-context" to="/meals">餐单已变化，请返回重新选择 ↗</Link>}
            {preview && <div className="explore-position">{adjusted ? '手动选点 · 待确认' : '校正搜索中心'}</div>}
            {locating && <button className="btn ghost sm" onClick={() => pending.current.controller?.abort()}>取消定位</button>}
            {committed && !preview && !locating && <div className="explore-position">
              <span>{centerName} · {range}内{accuracy !== null && ` · 估算精度约 ${accuracy} 米`}</span>
              <button type="button" disabled={busy} onClick={() => adjustPosition()}>校正位置</button>
            </div>}
            {(preview || message) && <p className="explore-message" role="status">{preview
              ? adjusted ? '确认后使用新位置。' : '拖动圆点或轻点地图选位置。'
              : <>{message}{places.length > 0 && (kind === 'dish' || (kind === 'category' && category < 2)) && '配送以平台为准。'}</>}</p>}
            {!preview && (locationAction === 'retry' || locationAction === 'manual') && !busy && <div className="position-confirm">
              {locationAction === 'retry' && <button type="button" className="btn ghost sm" onClick={() => locate(false, resumeTask.current)}>用普通模式重试定位</button>}
              <button type="button" className="btn ghost sm" onClick={searchLandmark}>改用地标</button>
            </div>}
            {preview && <div className="position-confirm">
              <button type="button" className="btn primary sm" disabled={busy || !adjusted} onClick={() => applyPosition(preview, resumeTask.current)}>确认使用此位置</button>
            </div>}
            {(state === 'setup' || state === 'error') && <button className="btn ghost sm" onClick={() => { setState('loading'); setMessage('正在重新连接…'); setAttempt(a => a + 1) }}>重新连接地图</button>}
          </div>
          {meal && restaurant && <Link className="return-restaurant" to={`/meals#meal-${meal.slot}`}
            onClick={() => chooseRestaurant(meal.slot, restaurant)}>
            选「{restaurant.name}」返回餐单 ↗
          </Link>}
          {(places.length > 0 || districts.length > 0) && <div className="explore-result-count"><span>{districts.length ? districts.length + ' 个区域' : places.length + ' 处发现'}</span><span>{resultLabel}</span></div>}
          <div className="explore-result-list">
            {districts.map(item => <button type="button" className="explore-place district-choice" key={item.adcode} onClick={() => chooseDistrict(item)}>
              <div className="explore-place-meta"><span>{{ province: '省级区域', city: '城市 / 地区', district: '区县' }[item.level]}</span><span>选择区域 ↗</span></div>
              <h2>{item.name}</h2>
            </button>)}
            {places.map((place, index) => <button className={`explore-place ${selected === place.id ? 'selected' : ''}`} key={place.id} onClick={() => selectPlace(place, kind)}>
              <div className="explore-place-meta"><span>地点 {String(index + 1).padStart(2, '0')}{place.distanceMeters != null && ` · ${place.distanceMeters} 米`}</span><span>{place.restaurant ? '高德 MCP' : '高德地图'}</span></div>
              <h2>{place.name}</h2>
              {place.restaurant && <div className="dining-price">
                <strong>{place.restaurant.cost === null ? '人均未知 · 先核价' : '人均约 ¥' + place.restaurant.cost}</strong>
                {place.restaurant.rating && <span>★ {place.restaurant.rating}</span>}
                <span>{meal?.term}相关</span>
              </div>}
              <p><MapIcon name="pin" />{[...new Set([place.pname, place.cityname, place.adname, place.address].filter(Boolean))].join(' · ') || '暂无详细地址'}</p>
              <div className="explore-place-bottom"><span>{selected === place.id ? '正在地图中查看' : place.restaurant ? '查看并选择这家店' : (kind === 'address' || region) ? (meal ? '选这里，查附近餐厅' : '设为搜索中心') : '在地图中查看'}</span><span>↗</span></div>
            </button>)}
          </div>
        </aside>
      </MapSheet>}
    </div>
  </div>
}
