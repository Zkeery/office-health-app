import { ExerciseTitle } from '../components/ExerciseTitle'
import { StudioHeader } from '../components/StudioHeader'
import { Link } from 'react-router-dom'
import { useApp } from '../store/AppContext'
import { getExercise } from '../data/exercises'

export function WeekPlan() {
  const { weekPlans, isMember, weekCheckInCount, weeklyCheckInTarget, todayCompletedExercises, completedExercises } = useApp()

  return (
    <div className="page studio-page week-page">
      <StudioHeader eyebrow={<>WEEK · {weekPlans[0]?.date.slice(5)} 至 {weekPlans.at(-1)?.date.slice(5)}</>} title="七日计划" description={<>从今天起七天 · 本周打卡 {weekCheckInCount} / {weeklyCheckInTarget} 天</>} motif="week" />

      <div className="stack">
        {weekPlans.map((day, idx) => {
          const locked = !isMember && idx >= 3
          const doneIds = day.isToday
            ? todayCompletedExercises
            : completedExercises[day.date] ?? []
          return (
            <article
              key={day.date}
              className={`week-card ${day.isToday ? 'today' : ''} ${locked ? 'locked' : ''}`}
            >
              <div className="week-card-head">
                <div>
                  <span className="day-label">{day.dayLabel}</span>
                  <span className="day-date">{day.date.slice(5)}</span>
                </div>
                {day.isToday && <span className="pill brand">已做 {day.exerciseIds.filter(id => doneIds.includes(id)).length} / {day.exerciseIds.length} 项</span>}
              </div>
              {locked ? (
                <span className="locked-caption">会员可见</span>
              ) : (
                <>
                  <p className="diet-focus">
                    饮食焦点 · <strong>{day.dietFocus}</strong>
                  </p>
                  <ul className="ex-list">
                    {day.exerciseIds.map((id) => {
                      const ex = getExercise(id)
                      if (!ex) return null
                      const done = doneIds.includes(id)
                      return (
                        <li key={id} className={done ? 'done' : ''}>
                          <span>{ex.icon}</span>
                          <span>
                            {day.isToday ? <Link to={`/exercise#${id}`}><ExerciseTitle exercise={ex} /> ↗</Link> : <ExerciseTitle exercise={ex} />} · {ex.durationMin} 分钟
                          </span>
                          {done && <span className="ok-text">✓</span>}
                        </li>
                      )
                    })}
                  </ul>
                  {day.isToday && (
                    <div className="row gap">
                      <Link to="/meals" className="btn ghost sm">
                        今日餐单
                      </Link>
                      <Link to="/exercise" className="btn primary sm">
                        去做运动
                      </Link>
                    </div>
                  )}
                </>
              )}
            </article>
          )
        })}
      </div>
      {!isMember && <p className="hint">免费版可查看从今天起 3 天，演示会员可查看 7 天。 <Link to="/membership" className="link">查看会员权益 →</Link></p>}
    </div>
  )
}
