import type { Restaurant } from '../data/dining'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppContext'
import { parseDiet, planIssues, todayISO } from '../data/meals'
import { mealLimit, resolveMealSearch } from '../data/mealSearch'
import { recommend } from '../services/recommend'
import { CATEGORIES, nearbyPlaces, pointOf, RADIUS, searchCenter, type Center } from '../services/nearby'
import { loadMap, MAP_TIMEOUT_MS, MapLoadTimeout, MapSetupRequired, normalizePlaces, type MapSDK, type Place } from '../services/amap'

type SearchKind = 'address' | 'dish' | 'category'
type MealSearch = ReturnType<typeof resolveMealSearch>

function MapIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    map: 'm3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3Z M9 2v17 M15 5v17',
    user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 22v-3a8 8 0 0 1 16 0v3',
    food: 'M4 2v7h6V2 M7 2v20 M18 2c-4 4-4 10 0 10h2V2 M20 12v10',
    cup: 'M3 5h14v10a6 6 0 0 1-12 0V5 M17 7h2a3 3 0 1 1 0 6h-2 M3 22h16',
    tree: 'm12 2-6 8h3l-5 7h16l-5-7h3Z M12 17v5',
    sport: 'm5 3-2 2 16 16 2-2 M3 9l6-6 M15 21l6-6 M8 16l8-8',
    locate: 'M12 1v4 M12 19v4 M1 12h4 M19 12h4 M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  }
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.pin} /></svg>
}

export function NearbyMap() {
  const { todayMeals, profile } = useApp()
  const { search } = useLocation()
  const valid = todayMeals && profile && !planIssues(todayMeals, profile.dailyBudget, profile.dietaryNotes).length
  const meal = valid ? resolveMealSearch(search, todayMeals, todayISO(), profile.dietaryNotes) : null
  const limit = meal && valid ? mealLimit(todayMeals, meal.slot, profile.dailyBudget) : 0
  const expired = !meal && new URLSearchParams(search).has('meal')
  return <MapView key={meal ? [meal.day, meal.slot, meal.meal.id, limit, profile?.dietaryNotes].join(':') : 'plain'} limit={limit} meal={meal} expired={expired} />
}

function MapView({ meal, expired, limit }: { limit: number; meal: MealSearch; expired: boolean }) {
  const { profile, chooseRestaurant } = useApp()
  const dining = !!meal
  const pinned = useRef<Center | null>(null)
  const moving = useRef(false)
  const [centerName, setCenterName] = useState('')
  const [kind, setKind] = useState<SearchKind>('address')
  const results = useRef<HTMLDivElement>(null)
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
      instance.on('dragstart', () => {
        pinned.current = null
        requests.id++
        requests.controller?.abort()
        window.clearTimeout(requests.timer)
        setBusy(false)
        setCenterName('')
        setArea('已移动地图，请重新搜索此区域。')
        clearResults()
        setMessage('已切换到地图中心，请重新搜索此区域。')
      })
      instance.on('complete', () => {
        if (!cancelled) { window.clearTimeout(timeout); setState('ready'); setMessage(dining ? '先搜索地址并选择地点，或使用定位。' : '搜索地址或定位后，可查询周边。') }
      })
    }).catch(error => {
      if (cancelled) return
      window.clearTimeout(timeout)
      setState(error instanceof MapSetupRequired ? 'setup' : 'error')
      if (error instanceof MapSetupRequired) setMessage('高德地图尚未配置，暂时无法加载真实地图与地点。')
      else if (error instanceof MapLoadTimeout) setMessage(timeoutMessage)
      else setMessage('高德地图连接失败，请检查网络、Key 和域名配置后重试。')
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
  }, [attempt, dining])

  function clearResults() {
    results.current?.scrollTo(0, 0)
    setPlaces([])
    setSelected('')
    setUpdated('')
    setResultLabel('等待搜索')
    setRestaurant(null)
    if (markers.current.length) map.current?.remove(markers.current)
    markers.current = []
  }

  function focus(center: Center) {
    pinned.current = center
    setCenterName(center.name)
    map.current?.setZoomAndCenter(16, center.point, true)
  }

  const locate = () => {
    if (!sdk.current || !map.current || busy) return
    const id = ++pending.current.id
    setBusy(true)
    setMessage('正在获取位置，请在浏览器中选择是否允许定位…')
    const geolocation = new sdk.current.Geolocation({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0, convert: true, showMarker: false, showCircle: false, panToLocation: false })
    geolocation.getCurrentPosition((status, result) => {
      if (pending.current.id !== id || !map.current) return
      setBusy(false)
      if (status !== 'complete' || !result?.position) { setMessage('未能获取位置，可输入地址选择搜索中心。'); return }
      clearResults()
      focus({ name: '我的位置', point: pointOf(result.position) })
      setArea(`定位时间 ${new Date().toLocaleTimeString()}，${result.accuracy ? '精度约 ' + Math.round(result.accuracy) + ' 米' : '精度未知'}`)
      if (meal) search('dish')
      else setMessage('已定位，点击“搜索此区域”查询周边。')
    })
  }

  function selectPlace(place: Place, kind: SearchKind) {
    if (!map.current || !sdk.current) return
    const point = pointOf(place.location)
    setSelected(place.id)
    if (kind === 'address') {
      focus({ name: place.name, point })
      if (meal) search('dish')
      else setMessage('已选中地点，点击分类查询周边。拖动地图可更换中心。')
    } else {
      // Previewing a result must not silently change the next query's origin.
      map.current.setZoomAndCenter(16, point, true)
      if (meal && kind === 'dish' && place.restaurant) setRestaurant(place.restaurant)
    }
  }

  function search(kind: SearchKind, nextCategory = category) {
    const instance = map.current
    const api = sdk.current
    if (!api || !instance) return
    const nearby = kind !== 'address'
    const term = kind === 'dish' ? meal?.term : nearby ? '' : keyword.trim()
    if (kind === 'dish' && !term) return
    if (!nearby && !term) { setMessage('请输入城市、地址或地点名称。'); return }
    if (nearby && !pinned.current && places.length) {
      setMessage('请先在列表或地图上选中地点，或拖动地图指定区域。')
      return
    }
    const center = nearby ? searchCenter(pinned.current, instance, moving.current) : null
    if (nearby && !center) {
      setMessage(moving.current ? '地图移动中，请停稳后再搜索。' : '请先选择地点、定位，或将地图放大到街区。')
      return
    }
    if (!nearby) {
      pinned.current = null
      setCenterName('')
    }
    const index = kind === 'category' ? nextCategory : 0
    const categoryInfo = CATEGORIES[index]
    const label = kind === 'dish' ? term + '相关餐厅' : nearby ? categoryInfo.label : '地点搜索'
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
        : center ? `找到 ${found.length} 个${label}，按直线距离排序。`
          : meal ? `选一个地点，在附近找“${meal.term}”。` : '选一个地点作为周边搜索中心。'))
      markers.current = found.map((place, i) => {
        const marker = new api.Marker({ position: place.location, title: place.name, content: `<span class="explore-marker">${i + 1}</span>`, offset: new api.Pixel(-18, -18) })
        marker.on('click', () => { if (pending.current.id === id) selectPlace(place, kind) })
        return marker
      })
      if (found.length) {
        instance.add(markers.current)
        if (!center) instance.setFitView(markers.current, true)
      }
      if (center) {
        pinned.current = center
        setCenterName(center.name)
        // Keep the chosen center fixed across category changes and result previews.
        instance.setZoomAndCenter(15, center.point, true)
        setArea(`本次查询以${center.name}为中心，半径 1.5 公里。`)
      } else setArea(`本次搜索：${term}`)
    }
    if (kind === 'dish' && center && term) {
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
    const service = new api.PlaceSearch({ pageSize: center ? 25 : 10, ...(center ? { type: categoryInfo.type } : {}) })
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
      show(center ? nearbyPlaces(raw, center, categoryInfo.type).slice(0, 10) : raw)
    }
    if (center) service.searchNearBy(term ?? '', new api.LngLat(...center.point), RADIUS, callback)
    else service.search(term!, callback)
  }

  return <div className={`explore-page${meal || expired ? ' dining-map' : ''}`}>
    <header className="explore-header">
      <Link to="/" className="explore-brand"><span className="explore-logo"><MapIcon name="pin" /></span><strong>工位地图<span>·</span></strong></Link>
      <span className="explore-tagline">好好吃饭，也出去走走</span>
      <span className="explore-online"><i />{state === 'ready' ? '高德在线' : '连接地图'}</span>
      <Link to="/me" className="explore-profile"><MapIcon name="user" /><span>我的档案</span></Link>
    </header>
    <nav className="explore-rail" aria-label="地图导航">
      <Link to="/map" className="active"><MapIcon name="map" /><span>地图</span></Link>
      <Link to="/meals"><MapIcon name="food" /><span>出餐</span></Link>
      <Link to="/exercise"><MapIcon name="sport" /><span>运动</span></Link>
      <Link to="/me"><MapIcon name="user" /><span>我的</span></Link>
      <span className="explore-rail-note">GOOD<br />AROUND<br />YOU</span>
    </nav>
    <main className="explore-canvas">
      <div ref={container} className="explore-map" aria-label="高德地图" />
      <div className="explore-search-stack">
        <form className="explore-search" onSubmit={event => { event.preventDefault(); search('address') }}>
          <span className="explore-search-label"><MapIcon name="pin" />探索</span>
          <MapIcon name="search" /><input aria-label="搜索地点" value={keyword} onChange={event => setKeyword(event.target.value)} placeholder={meal ? '先输入地址或地标' : '搜索城市、店名或地点'} />
          <button disabled={state !== 'ready' || busy} aria-label="搜索地点">搜索</button>
        </form>
        {meal && <div className="dish-context">
          <div><strong>{meal.label} · {meal.meal.name}</strong><Link to={`/meals#meal-${meal.slot}`}>返回餐单 ↗</Link></div>
          <p title={profile?.dietaryNotes}>本餐 ¥{limit} 内 · 日预算 ¥{profile?.dailyBudget} · {profile?.dietaryNotes || '无特殊忌口'}</p>
          <p>高德 MCP 搜“{meal.term}” · 菜品、价格和忌口请核实</p>
        </div>}
        {expired && <Link className="dish-context" to="/meals">餐单已变化，请返回重新选择 ↗</Link>}
        <div className="explore-filters" aria-label="地点分类">{CATEGORIES.map((item, index) => <button key={item.label} className={kind === 'category' && category === index ? 'active' : ''} aria-pressed={kind === 'category' && category === index} disabled={state !== 'ready' || busy} onClick={() => search('category', index)}><MapIcon name={item.icon} />{item.label}</button>)}</div>
      </div>
      <button className="explore-search-area" disabled={state !== 'ready' || busy} onClick={() => search(meal ? 'dish' : 'category')}><MapIcon name="search" />{busy ? '正在搜索…' : meal ? '附近找' + meal.term : '搜索此区域'}</button>
      <aside className="explore-results" aria-label="附近地点列表">
        <div className="explore-panel-head"><p className="explore-kicker">就在你附近</p><div className="explore-title"><h1>{meal ? '找附近餐厅' : '附近有好去处'}<span>·</span></h1><span>1.5 km</span></div>
          <div className="explore-position"><span><i />{centerName ? '中心 · ' + centerName : '以地图中心为范围'}</span><button onClick={locate} disabled={state !== 'ready' || busy}>定位我的位置</button></div>
          <p className="explore-message" role="status">{message}</p>
          {(state === 'setup' || state === 'error') && <button className="btn ghost sm" onClick={() => { setState('loading'); setMessage('正在重新连接…'); setAttempt(a => a + 1) }}>重新连接地图</button>}
        </div>
        {meal && restaurant && <Link className="return-restaurant" to={`/meals#meal-${meal.slot}`}
          onClick={() => chooseRestaurant(meal.slot, restaurant)}>
          选「{restaurant.name}」返回餐单 ↗
        </Link>}
        <div className="explore-result-count"><span>{places.length} 处发现</span><span>{resultLabel}</span></div>
        <div className="explore-result-list" ref={results}>
          {!places.length && <div className="explore-empty"><MapIcon name="map" /><h2>{busy ? '寻找附近的好去处' : '从一个地点开始'}</h2><p>{kind === 'dish' ? '可更换地点重试，或返回餐单调整预算与饮食档案。' : '搜索城市、街道或店名，将地图移到想探索的位置，再搜索此区域。'}</p><span>餐厅 · 咖啡 · 公园 · 运动</span></div>}
          {places.map((place, index) => <button className={`explore-place ${selected === place.id ? 'selected' : ''}`} key={place.id} onClick={() => selectPlace(place, kind)}>
            <div className="explore-place-meta"><span>地点 {String(index + 1).padStart(2, '0')}{place.distanceMeters != null && ` · ${place.distanceMeters} 米`}</span><span>{place.restaurant ? '高德 MCP' : '高德地图'}</span></div>
            <h2>{place.name}</h2>
            {place.restaurant && <div className="dining-price">
              <strong>{place.restaurant.cost === null ? '人均未知 · 先核价' : '人均约 ¥' + place.restaurant.cost}</strong>
              {place.restaurant.rating && <span>★ {place.restaurant.rating}</span>}
              <span>{meal?.term}相关</span>
            </div>}
            <p><MapIcon name="pin" />{place.address || '暂无详细地址'}</p>
            <div className="explore-place-bottom"><span>{selected === place.id ? '正在地图中查看' : place.restaurant ? '查看并选择这家店' : kind === 'address' && meal ? '选这里，查附近餐厅' : '在地图中查看'}</span><span>↗</span></div>
          </button>)}
        </div>
        <footer className="explore-panel-footer"><span>✓ 高德地点数据</span><span>{updated ? `${updated} 更新` : '在线查询'}</span></footer>
      </aside>
      <div className="explore-map-actions"><div><button aria-label="放大地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomIn()}>+</button><button aria-label="缩小地图" disabled={state !== 'ready'} onClick={() => map.current?.zoomOut()}>−</button></div><button aria-label="定位我的位置" disabled={state !== 'ready' || busy} onClick={locate}><MapIcon name="locate" /></button></div>
      <p className="explore-map-note">发现身边，不必走远</p>
      <details className="explore-data-note"><summary>地图与数据说明</summary><p>{area}</p><p>选址后仅向高德发送中心点和搜索词。MCP 优先核对最多 6 家相关餐饮候选，按店名与类型筛选，价格未知的排后。选店仅保存商家信息。地点资料以高德更新为准，不代表实时营业或价格，也未验证饮食忌口。</p></details>
    </main>
  </div>
}
