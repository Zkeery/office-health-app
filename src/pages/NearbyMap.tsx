import { deviceLocation, LocationError, manualPreview, type LocationPreview } from '../services/deviceLocation'
import type { Restaurant } from '../data/dining'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppContext'
import { mealProfile, parseDiet, planIssues, todayISO } from '../data/meals'
import { mealLimit, resolveMealSearch } from '../data/mealSearch'
import { recommend } from '../services/recommend'
import { districtPlaces, lookupDistricts, queryIntent, requestPlaces, searchScope } from '../services/mapQuery'
import { CATEGORIES, nearbyPlaces, pointOf, type Center } from '../services/nearby'
import { loadMap, MAP_TIMEOUT_MS, MapLoadTimeout, MapSetupRequired, normalizePlaces, type MapSDK, type Place, type District } from '../services/amap'

type SearchKind = 'address' | 'dish' | 'category' | 'keyword'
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
  const dining = !!meal
  const pinned = useRef<Center | null>(null)
  const moving = useRef(false)
  const dragged = useRef(false)
  const [region, setRegion] = useState<District | null>(null)
  const [districts, setDistricts] = useState<District[]>([])
  const pin = useRef<AMap.Marker | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<LocationPreview | Center | null>(null)
  const reviewing = useRef(false)
  const [centerName, setCenterName] = useState('')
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
  const [message, setMessage] = useState('正在连接高德地图…')
  const [keyword, setKeyword] = useState('')
  const [locationAction, setLocationAction] = useState<'cancel' | 'retry' | 'manual' | null>(null)
  const locating = locationAction === 'cancel'
  const [collapsed, setCollapsed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [places, setPlaces] = useState<Place[]>([])
  const [updated, setUpdated] = useState('')
  const [area, setArea] = useState('初始视野为全国地图，可搜索城市、地址或点击定位。')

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
        drawPin(point)
        setArea('手动选点尚未确认。')
        setMessage('已调整蓝点，可继续点地图修改。确认后才查附近。')
      })
      instance.on('dragstart', () => {
        if (reviewing.current) return
        pinned.current = null
        dragged.current = true
        setRegion(null)
        removePin()
        setPreview(null)
        requests.id++
        requests.controller?.abort()
        window.clearTimeout(requests.timer)
        setBusy(false)
        setCenterName((instance?.getZoom() ?? 0) >= 12 ? '地图中心' : '')
        setArea('已移动地图，请重新搜索此区域。')
        clearResults()
        setMessage('已切换到地图中心，请重新搜索此区域。')
      })
      instance.on('complete', () => {
        if (!cancelled) { window.clearTimeout(timeout); setState('ready'); setMessage(dining ? '先搜索地址并选择地点，或使用定位。' : '先选地点，再看附近。') }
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
      pin.current = null
      instance?.destroy()
      map.current = null
      sdk.current = null
      markers.current = []
    }
  }, [attempt, dining])

  function clearResults() {
    setLocationAction(null)
    results.current?.scrollTo(0, 0)
    setPlaces([])
    setDistricts([])
    setSelected('')
    setUpdated('')
    setResultLabel('等待搜索')
    setRestaurant(null)
    if (markers.current.length) map.current?.remove(markers.current)
    markers.current = []
  }

  function removePin() {
    if (pin.current) map.current?.remove(pin.current)
    pin.current = null
  }

  function drawPin(center: Center) {
    removePin()
    if (!map.current || !sdk.current) return
    pin.current = new sdk.current.Marker({
      position: center.point,
      title: '搜索中心',
      content: '<span class="search-center-dot" aria-label="搜索中心"></span>',
      offset: new sdk.current.Pixel(-10, -10),
      zIndex: 120,
    })
    map.current.add(pin.current)
  }

  function focus(center: Center) {
    pinned.current = center
    dragged.current = false
    setRegion(null)
    setCenterName(center.name)
    drawPin(center)
    map.current?.setZoomAndCenter(16, center.point, true)
  }

  function changeLocation() {
    reviewing.current = false
    setKind('address')
    pinned.current = null
    dragged.current = false
    setRegion(null)
    removePin()
    clearResults()
    setPreview(null)
    setCenterName('')
    setKeyword('')
    setArea('等待选择新地点。')
    setMessage('请输入城市和地标，选中地点后再搜索附近。')
    map.current?.setZoomAndCenter(4, [104.1, 35.8], true)
    input.current?.focus()
  }

  function searchLandmark() {
    if (centerName || dragged.current) { changeLocation(); return }
    setLocationAction(null)
    setMessage(region ? '请输入所选区域内的地标。' : '请输入省市、区县或地标，再选择候选。')
    input.current?.focus()
    input.current?.select()
  }

  function confirmPosition() {
    if (!preview || busy) return
    reviewing.current = false
    focus(preview)
    setPreview(null)
    setArea('accuracy' in preview ? `浏览器报告精度约 ${preview.accuracy} 米，蓝点为已确认的搜索中心。` : '已使用手动选点作为搜索中心。')
    if (meal) search('dish')
    else setMessage('已确认蓝点位置，可输入关键词或选择分类查附近。')
  }

  async function locate(highAccuracy = true) {
    const instance = map.current
    const api = sdk.current
    if (!api || !instance || busy || preview) return
    const id = ++pending.current.id
    const controller = new AbortController()
    pending.current.controller?.abort()
    pending.current.controller = controller
    setBusy(true)
    setCollapsed(false)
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
      clearResults()
      setKeyword('')
      pinned.current = null
      dragged.current = false
      setRegion(null)
      setCenterName('')
      reviewing.current = true
      setPreview(fix)
      setKind('address')
      drawPin(fix)
      instance.setZoomAndCenter(16, fix.point, true)
      setArea('蓝点为设备估算位置，尚未用于周边查询。')
      setMessage(`设备估算精度约 ${fix.accuracy} 米，实际可能有偏差。点地图可调整蓝点，确认后才查附近。`)
    } catch (error) {
      if (pending.current.id !== id || map.current !== instance) return
      if (controller.signal.aborted) {
        setLocationAction(null)
        setMessage('已取消定位，可手动搜索地标。')
        return
      }
      const reason = error instanceof LocationError ? error.message : '无法定位，请搜索地标。'
      if (pinned.current && 'accuracy' in pinned.current) {
        pinned.current = null
        removePin()
        clearResults()
        setCenterName('')
        setArea('本次定位不可用，请重新选择地点。')
      }
      setLocationAction(error instanceof LocationError && error.canRetryStandard ? 'retry' : 'manual')
      setMessage(reason + (pinned.current || region ? ' 仍使用已选范围。' : ''))
    } finally {
      if (pending.current.id === id && map.current === instance) setBusy(false)
    }
  }

  function selectPlace(place: Place, kind: SearchKind) {
    if (!map.current || !sdk.current || busy) return
    const point = pointOf(place.location)
    setCollapsed(false)
    setSelected(place.id)
    if (kind === 'address' || (region && !pinned.current)) {
      focus({ name: place.name, point })
      setKeyword('')
      if (meal) search('dish')
      else setMessage('已选中地点，可搜附近或点“换地点”重新选址。')
    } else {
      // Previewing a result must not silently change the next query's origin.
      map.current.setZoomAndCenter(16, point, true)
      if (meal && kind === 'dish' && place.restaurant) setRestaurant(place.restaurant)
    }
  }

  function chooseDistrict(item: District) {
    if (busy) return
    pinned.current = null
    dragged.current = false
    removePin()
    clearResults()
    setCenterName('')
    setRegion(item)
    setKeyword('')
    setKind('address')
    setArea('已限定检索区域 · ' + item.name)
    setMessage(meal ? '已选区域，请再搜索并选择附近地标，才能推荐餐厅。' : '已选区域，可搜索公园等类别，或选择具体地标。')
    const center = item.center
    if (center && typeof center.getLng === 'function' && typeof center.getLat === 'function') {
      map.current?.setZoomAndCenter({ province: 7, city: 10, district: 12 }[item.level], center, true)
    }
    input.current?.focus()
  }

  async function submitSearch() {
    const api = sdk.current
    if (!api || busy || preview) return
    setCollapsed(false)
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

  function search(kind: SearchKind, nextCategory = category, inputTerm = keyword.trim()) {
    const instance = map.current
    const api = sdk.current
    // Confirmation pins synchronously, before React commits the new preview state.
    if (!api || !instance || busy || (preview && !pinned.current)) return
    setCollapsed(false)
    const nearby = kind !== 'address'
    const term = kind === 'dish' ? meal?.term : kind === 'category' ? '' : inputTerm
    if (kind === 'dish' && !term) return
    if ((!nearby || kind === 'keyword') && !term) { setMessage('请输入城市、地址或地点名称。'); return }
    const scope = searchScope(pinned.current, region, dragged.current, instance, moving.current)
    const center = nearby ? scope.center : null
    const district = scope.region
    if (nearby && !center && (!district || kind === 'dish')) {
      if (!district && !districts.length) clearResults()
      setMessage(moving.current ? '地图移动中，请停稳后再搜索。' : district
        ? '请在所选区域内搜索并选择具体地标，再查附近餐厅。'
        : districts.length ? '请先从下方选择区域，再搜索类别。' : '请先定位并确认蓝点，或输入省市、区县或地标并选择。')
      input.current?.select()
      return
    }
    const index = kind === 'category' ? nextCategory : 0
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
      setUpdated(new Date().toLocaleTimeString())
      setMessage(summary || (!found.length
        ? '未找到匹配地点，请更换关键词或区域。'
        : district ? `选定区域内找到 ${found.length} 个地点，点击可设为搜索中心。`
        : center ? `找到 ${found.length} 个${label}，按直线距离排序。`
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
        drawPin(center)
        setCenterName(center.name)
        // Keep the chosen center fixed across category changes and result previews.
        instance.setZoomAndCenter(15, center.point, true)
        setArea(`本次查询以${center.name}为中心，半径 1.5 公里。`)
      } else setArea(district ? '限定区域 · ' + district.name : '全国候选，选择地标后再查附近。')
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
    const callback = (status: string, result: Parameters<typeof normalizePlaces>[0]) => {
      window.clearTimeout(timeout)
      if (!current()) return
      setBusy(false)
      if (status !== 'complete' && status !== 'no_data') { setMessage('高德地点查询失败，请检查权限、额度与网络。'); return }
      const raw = status === 'complete' ? normalizePlaces(result) : []
      show(center ? nearbyPlaces(raw, center, categoryInfo.type).slice(0, 10)
        : district ? districtPlaces(raw, district, kind === 'category' ? categoryInfo.type : undefined).slice(0, 10) : raw)
    }
    try {
      const started = requestPlaces(api, { kind, term: term ?? '', category: index, center, district }, callback)
      if (!started) {
        window.clearTimeout(timeout)
        setBusy(false)
        setMessage('请先选择区域或地标，再查附近。')
      }
    } catch { callback('error', {}) }
  }

  const compact = !collapsed && !meal && !expired && !places.length && !districts.length && !preview && !centerName && !region
  return <div className={`explore-page${meal || expired ? ' dining-map' : ''}`}>
    <div className={`explore-canvas${compact ? ' awaiting-place' : ''}${collapsed ? ' panel-closed' : ''}${preview ? ' position-preview' : ''}${region || !centerName ? ' unpinned' : ''}`}>

      <div className="explore-search-stack">
        <form className="explore-search" onSubmit={event => { event.preventDefault(); void submitSearch() }}>
          {centerName || region || preview ? <button type="button" className="explore-search-label" disabled={busy} onClick={changeLocation}>换地点</button> :
            <span className="explore-search-label"><MapIcon name="pin" />探索</span>}
          <MapIcon name="search" /><input ref={input} aria-label="搜索地点" disabled={!!preview} value={keyword} onChange={event => setKeyword(event.target.value)} placeholder={preview ? '请先核对蓝点' : centerName ? '在附近搜索，例如咖啡' : region ? '在所选区域搜类别或地标' : '输入省市、区县或地标'} />
          <button disabled={state !== 'ready' || busy || !!preview} aria-label="搜索地点">{centerName ? '搜附近' : region ? '区域搜' : '搜索'}</button>
        </form>
        <div className="explore-filters" aria-label="地点分类">{CATEGORIES.map((item, index) => <button key={item.label} className={kind === 'category' && category === index ? 'active' : ''} aria-pressed={kind === 'category' && category === index} disabled={state !== 'ready' || busy || !!preview} onClick={() => search('category', index)}><MapIcon name={item.icon} />{item.label}</button>)}</div>
      </div>
      <div className="map-stage">
        <div ref={container} className="explore-map" aria-label="高德地图" />
        <button className="panel-toggle" type="button" aria-expanded={!collapsed} aria-controls="location-panel" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? preview ? '展开位置确认' : '展开搜索面板' + (places.length || districts.length ? ' · ' + (places.length || districts.length) : '') : '收起面板'}
        </button>
        <button className="explore-search-area" disabled={state !== 'ready' || busy || !!preview} onClick={() => search(meal ? 'dish' : 'category')}><MapIcon name="search" />{locating ? '正在定位…' : busy ? '正在搜索…' : meal ? '附近找' + meal.term : '搜索此区域'}</button>
        {selected && centerName && kind !== 'address' && <button className="return-center" type="button" onClick={() => {
          if (pinned.current) map.current?.setZoomAndCenter(15, pinned.current.point, true)
          setSelected('')
          setRestaurant(null)
        }}>回到搜索中心</button>}
        <div className="explore-map-actions">
          <button aria-label="放大地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomIn()}>+</button>
          <button aria-label="缩小地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomOut()}>−</button>
          {preview ? <button aria-label="蓝点居中" onClick={() => map.current?.setZoomAndCenter(16, preview.point, true)}><MapIcon name="locate" /></button>
            : <button aria-label="定位我的位置" disabled={state !== 'ready' || busy} onClick={() => locate()}><MapIcon name="locate" /></button>}
        </div>
      </div>
      <aside ref={results} hidden={collapsed} id="location-panel" className="explore-results" aria-label="附近地点列表">
        <div className="explore-panel-head">
          <div className="explore-title"><h1>{meal ? '附近餐厅' : districts.length ? '选择区域' : places.length ? '搜索结果' : '工位地图'}</h1><span>{state === 'ready' ? '地图已连接' : state === 'loading' ? '连接中' : '未连接'}</span></div>
          {meal && <div className="dish-context">
            <div><strong>{meal.label} · {meal.meal.name}</strong><Link to={`/meals#meal-${meal.slot}`}>返回餐单 ↗</Link></div>
            <p title={profile?.dietaryNotes}>本餐 ¥{limit} 内 · 日预算 ¥{profile?.dailyBudget} · {profile?.dietaryNotes || '无特殊忌口'}</p>
            <p>高德 MCP 搜“{meal.term}” · 菜品、价格和忌口请核实</p>
          </div>}
          {expired && <Link className="dish-context" to="/meals">餐单已变化，请返回重新选择 ↗</Link>}
          <div className="explore-position"><span><i />{preview ? ('accuracy' in preview ? '待确认 · 设备定位' : '待确认 · 手动选点') : centerName ? '1.5 公里内 · ' + centerName : region ? '区域 · ' + region.name : '尚未选择地点'}</span>{locating
            ? <button onClick={() => pending.current.controller?.abort()}>取消定位</button>
            : <button onClick={() => locate()} disabled={state !== 'ready' || busy || !!preview}>定位我的位置</button>}</div>
          <p className="explore-message" role="status">{message}</p>
          {(locationAction === 'retry' || locationAction === 'manual') && !busy && <div className="position-confirm">
            {locationAction === 'retry' && <button type="button" className="btn ghost sm" onClick={() => locate(false)}>用普通模式重试定位</button>}
            <button type="button" className="btn ghost sm" onClick={searchLandmark}>改用地标</button>
          </div>}
          {preview && <div className="position-confirm">
            <button type="button" className="btn primary sm" disabled={busy} onClick={confirmPosition}>确认使用此位置</button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => map.current?.setZoomAndCenter(16, preview.point, true)}>蓝点居中</button>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={changeLocation}>改用地标</button>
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
        {updated && <p className="explore-panel-footer">高德地点数据 · {updated} 更新</p>}
        <details className="explore-data-note"><summary>定位与数据说明</summary><p>{area}</p><p>点击定位会请求设备位置并由高德转换坐标，确认后才以蓝点查附近。可通过换地点改用地标。MCP 优先核对最多 6 家相关餐饮候选，按店名与类型筛选，价格未知的排后。选店仅保存商家信息。地点资料以高德更新为准，不代表实时营业或价格，也未验证饮食忌口。</p></details>
      </aside>
    </div>
  </div>
}
