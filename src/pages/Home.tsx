import { ExerciseTitle } from '../components/ExerciseTitle'
import { StudioHeader } from '../components/StudioHeader'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { checkInPoints } from '../store/checkIn'
import { useApp } from '../store/AppContext'
import { MealCard } from '../components/MealCard'
import { CheckInModal } from '../components/CheckInModal'
import { getExercise } from '../data/exercises'
import { todayISO, planIssues, mealProfile } from '../data/meals'
import { MealStatus } from '../components/MealStatus'
import type { MealSlot } from '../types'

export function Home() {
  const {
    isMember,
    profile: saved,
    todayMeals,
    ensureTodayMeals,
    confirmMeal,
    weekPlans,
    weekCheckInCount,
    weeklyCheckInTarget,
    todayCompletedExercises,
    checkIns,
  } = useApp()
  const profile = mealProfile(saved, todayMeals)
  const [checkOpen, setCheckOpen] = useState(false)
  const checkedToday = checkIns.some((c) => c.date === todayISO())

  useEffect(() => {
    ensureTodayMeals()
  }, [ensureTodayMeals])

  const todayPlan = weekPlans.find(day => day.isToday)
  const microIds = todayPlan?.exerciseIds ?? []

  const confirmed = Object.values(todayMeals?.confirmed ?? {}).filter(Boolean).length
  const moved = microIds.filter(id => todayCompletedExercises.includes(id)).length
  return (
    <div className="page studio-page home-page">
      <StudioHeader eyebrow={<>{todayISO()} · <Link to="/week">{todayPlan ? `第 ${weekPlans.indexOf(todayPlan) + 1} / 7 天` : '查看上期回顾 →'}</Link></>} title="今日安排" description={todayPlan?.dietFocus ?? '七天结束了，今天照常记录，随时可以开始下一期。'} sunrise />
      <section className="day-overview" aria-label="今日进度和打卡">
        <Link to="/meals"><span>已用餐</span><strong>{confirmed}<small> / 3 餐</small></strong></Link>
        <Link to="/exercise">{todayPlan ? <><span>计划内运动</span><strong>{moved}<small> / {microIds.length} 项</small></strong></> : <><span>今日运动</span><strong>{todayCompletedExercises.length}<small> 项</small></strong></>}</Link>
        <Link to="/week"><span>{todayPlan ? '本期' : '近七天'}打卡</span><strong>{weekCheckInCount}<small> / {weeklyCheckInTarget} 天</small></strong></Link>
        <button type="button" className="btn primary" onClick={() => setCheckOpen(true)}>
          {checkedToday ? '查看今日打卡' : `立即打卡反馈 +${checkInPoints(isMember)}`}
        </button>
      </section>
      <section className="section">
        <div className="section-head">
          <h2>今日餐单</h2>
          <Link to="/meals" className="link">
            调整餐单 →
          </Link>
        </div>
        <MealStatus compact />
        {todayMeals ? (
          <div className="stack">
            {(['breakfast', 'lunch', 'dinner'] as MealSlot[]).map((slot) => (
              <MealCard
                key={slot}
                slot={slot}
                meal={todayMeals[slot]}
                confirmed={!!todayMeals.confirmed[slot]}
                onConfirm={() => confirmMeal(slot)}
                blocked={planIssues(todayMeals, profile?.dailyBudget ?? 60, profile?.dietaryNotes ?? '').length > 0}
                showActions
              />
            ))}
          </div>
        ) : (
          <div className="empty-card">加载餐单中…</div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>今日运动</h2>
          <Link to="/exercise" className="link">
            全部运动 →
          </Link>
        </div>
        <div className="stack">
          {!todayPlan && <Link className="link" to="/week">回顾上期，开启新计划 →</Link>}
          {microIds.map((id) => {
            const ex = getExercise(id)
            if (!ex) return null
            const done = todayCompletedExercises.includes(id)
            return (
              <div key={id} className={`ex-mini ${done ? 'done' : ''}`}>
                <span className="ex-ico">{ex.icon}</span>
                <div className="grow">
                  <strong><ExerciseTitle exercise={ex} /></strong>
                  <p className="muted sm">
                    {ex.durationMin} 分钟 · 约 {ex.calories} kcal
                  </p>
                </div>
                {done ? <span className="pill ok">已完成</span> : <Link className="btn sm ghost" to={`/exercise#${id}`}>开始运动</Link>}
              </div>
            )
          })}
        </div>
        <Link to="/map" className="home-map-banner"><span>工位地图</span><span>查找附近餐厅与公园 →</span></Link>
      </section>
      <CheckInModal open={checkOpen} onClose={() => setCheckOpen(false)} />
    </div>
  )
}
