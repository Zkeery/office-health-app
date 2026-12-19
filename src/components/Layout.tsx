import { useLayoutEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { HistoryNavigation } from './HistoryNavigation'
import { Toast } from './Toast'
import { PointsChip } from './PointsChip'

const TABS = [
  { to: '/', label: '今日', icon: 'M3 10 12 3l9 7v10h-6v-6H9v6H3z', end: true },
  { to: '/week', label: '七日', icon: 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M8 15h2 M14 15h2' },
  { to: '/meals', label: '出餐', icon: 'M3 11h18a9 9 0 0 1-18 0ZM8 21h8M8 7l1-4m4 4 1-4' },
  { to: '/exercise', label: '运动', icon: 'M2 13h5l3-9 4 16 3-10 2 3h3' },
  { to: '/map', label: '地图', icon: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z' },
  { to: '/me', label: '我的', icon: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a8 5 0 0 1 16 0v2' },
]

export function Layout() {
  const { pathname, hash } = useLocation()
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target && main.current?.contains(target)) target.scrollIntoView({ block: 'start' })
    else main.current?.scrollTo(0, 0)
  }, [pathname, hash])
  const isMap = pathname === '/map'
  return (
    <div className={`phone-shell studio-shell ${isMap ? 'with-map' : ''}`}>
      <div className="phone-topbar">
        <NavLink className="brand" to="/" aria-label="工位行动首页">
          <span className="brand-mark">工</span>
          <span className="brand-name">工位行动</span>
        </NavLink>
        <HistoryNavigation />
        <PointsChip compact />
      </div>
      <main ref={main} className={isMap ? 'map-shell' : 'phone-main'}>
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="主导航">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}
          >
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
            <span className="tab-label">{t.label}</span>
          </NavLink>
        ))}
      </nav>
      <Toast />
    </div>
  )
}
