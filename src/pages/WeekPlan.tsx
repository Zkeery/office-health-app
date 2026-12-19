import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckInModal } from '../components/CheckInModal'
import { ExerciseTitle } from '../components/ExerciseTitle'
import { StudioHeader } from '../components/StudioHeader'
import { getExercise } from '../data/exercises'
import { mealEstimate } from '../data/mealSearch'
import { addDaysISO, SLOTS, todayISO } from '../data/meals'
import { useApp } from '../store/AppContext'
import { review } from '../store/planCycle'
import type { WeekDayPlan } from '../types'

const labels = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' }

function Review({ start }: { start: string }) {
  const stats = review(useApp(), start)
  return <div className="period-stats">
    <span>确认用餐 <strong>{stats.meals} 餐</strong></span>
    <span>完成运动 <strong>{stats.exercises} 项</strong></span>
    <span>打卡 <strong>{stats.count} 天</strong></span>
    <span>平均精力 <strong>{stats.energy ? stats.energy + ' / 5' : '暂无反馈'}</strong></span>
  </div>
}

function DayDetails({ day, past }: { day: WeekDayPlan; past: boolean }) {
  const { cycle, todayMeals, mealHistory, todayCompletedExercises, completedExercises, checkIns } = useApp()
  const menu = day.isToday ? todayMeals : past ? mealHistory.find(m => m.date === day.date)
    : cycle?.days.find(d => d.date === day.date)?.menu
  const done = day.isToday ? todayCompletedExercises : completedExercises[day.date] ?? []
  const ids = past ? done : day.exerciseIds
  const recorded = checkIns.find(c => c.date === day.date)
  const slots = SLOTS.filter(slot => !past || menu?.confirmed[slot])
  return <>
    <div className="section-head">
      <h2>{day.date.slice(5)} · {past ? '实际记录' : day.isToday ? '今日安排' : day.dayLabel}</h2>
      {recorded && <span className="pill ok">已打卡 · 精力 {recorded.energy} / 5</span>}
    </div>
    <div className="plan-columns">
      <section>
        <h3>三餐 {day.isToday && <Link className="link" to="/meals">查看与调整 →</Link>}</h3>
        {!past && <p className="diet-focus">{day.dietFocus}</p>}
        {slots.map(slot => <p key={slot} className="plan-item">
          <span>{labels[slot]}</span>
          <strong>{menu?.[slot]?.name ?? '暂时没有合适的搭配'}
            {menu?.restaurants?.[slot] && <small>{menu.restaurants[slot]?.name}</small>}
          </strong>
          <span>{menu?.confirmed[slot] ? '已确认' : menu?.[slot] ? '约 ¥' + mealEstimate(menu, slot) : ''}</span>
        </p>)}
        {!slots.length && <p className="hint">没有确认用餐的记录</p>}
      </section>
      <section>
        <h3>运动 {day.isToday && <Link className="link" to="/exercise">开始或换动作 →</Link>}</h3>
        {day.isToday && <p className="hint">计划内已做 {ids.filter(id => done.includes(id)).length} / {ids.length} 项</p>}
        {ids.map(id => {
          const ex = getExercise(id)
          if (!ex) return null
          return <p key={id} className="plan-item">
            <span>{ex.category}</span>
            <strong>{day.isToday ? <Link to={'/exercise#' + id}><ExerciseTitle exercise={ex} /> ↗</Link> : <ExerciseTitle exercise={ex} />}</strong>
            <span>{done.includes(id) ? '已完成' : ex.durationMin + ' 分钟'}</span>
          </p>
        })}
        {!ids.length && <p className="hint">没有完成运动的记录</p>}
      </section>
    </div>
    {past && <p className="hint">{recorded ? '按时吃饭 · ' + (recorded.ate ? '是' : '否') + '　运动反馈 · ' + (recorded.moved ? '是' : '否') : '当天未打卡'}</p>}
    {past && recorded?.note && <p>{recorded.note}</p>}
  </>
}

function PastRecords({ before }: { before: string }) {
  const { mealHistory, completedExercises, checkIns } = useApp()
  const [chosen, setChosen] = useState('')
  const dates = [...new Set([
    ...mealHistory.filter(menu => Object.values(menu.confirmed).some(Boolean)).map(menu => menu.date),
    ...Object.keys(completedExercises).filter(day => completedExercises[day].length),
    ...checkIns.map(c => c.date),
  ])].filter(day => day < before).sort().reverse()
  if (!dates.length) return null
  const date = dates.includes(chosen) ? chosen : dates[0]
  return <details className="card cycle-review">
    <summary>更早的记录</summary>
    <label className="field">查看日期
      <select value={date} onChange={e => setChosen(e.target.value)}>
        {dates.map(day => <option key={day}>{day}</option>)}
      </select>
    </label>
    <DayDetails day={{ date, isToday: false, dayLabel: '', exerciseIds: [], dietFocus: '' }} past />
  </details>
}

export function WeekPlan() {
  const { cycle, todayMeals, weekPlans } = useApp()
  const date = todayMeals?.date ?? weekPlans.find(d => d.isToday)?.date ?? todayISO()
  return <WeekView key={date + ':' + cycle?.start} date={date} />
}

function WeekView({ date }: { date: string }) {
  const { weekPlans: days, cycle, isMember, checkIns, profile, startNextCycle, replanRemaining } = useApp()
  const today = days.findIndex(day => day.isToday)
  const checked = checkIns.some(c => c.date === date)
  const previous = cycle?.previousStart
  const [selected, select] = useState(today < 0 ? 6 : today)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const count = days.filter(d => checkIns.some(c => c.date === d.date)).length
  const ended = today < 0
  const start = days[0]?.date
  if (!start) return <p>暂无计划</p>
  const locked = (i: number) => !isMember && !ended && i > today + 2
  return <div className="page studio-page week-page">
    <StudioHeader eyebrow={start.slice(5) + ' 至 ' + days[6].date.slice(5)}
      title={ended ? '本期回顾' : '七日计划'}
      description={ended ? '准备好再开始，今天的餐单和记录会一起带入。' :
        '第 ' + (today + 1) + ' / 7 天 · 本期打卡 ' + count + ' 天 · ' + (profile?.exercisePreference ?? '均衡')} />
    {ended && <section className="card cycle-review">
      <Review start={start} />
      <div className="row gap wrap">
        <button className="btn primary" onClick={startNextCycle}>沿用当前偏好，开启下一期</button>
        <Link className="btn ghost" to="/me">先调整档案</Link>
      </div>
    </section>}
    <div className="date-strip" aria-label="本期日期">
      {days.map((day, i) => <button key={day.date} type="button" aria-pressed={selected === i}
        aria-label={day.dayLabel + ' ' + day.date.slice(5) + (locked(i) ? ' 会员可见' : checkIns.some(c => c.date === day.date) ? ' 已打卡' : '')}
        aria-current={day.isToday ? 'date' : undefined} onClick={() => { select(i); setConfirm(false) }}>
        {day.dayLabel}<strong>{day.date.slice(8)}</strong><small aria-hidden="true">
          {locked(i) ? <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="7" width="10" height="8" rx="2"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>
            : checkIns.some(c => c.date === day.date) && '✓'}
        </small>
      </button>)}
    </div>
    {days.map((day, i) => <article className="card day-sheet" key={day.date} hidden={selected !== i}>
      {locked(i) ? <p>免费版可查看本期过往记录和今天起最多 3 天的安排。 <Link to="/membership" className="link">会员权益 →</Link></p>
        : <DayDetails day={day} past={day.date < date} />}
      {day.isToday && <div className="row gap wrap">
        <button className="btn primary sm" onClick={() => setOpen(true)}>{checked ? '查看今日打卡' : '今日打卡'}</button>
        <button className="btn ghost sm" onClick={() => setConfirm(!confirm)} aria-expanded={confirm}>重新规划剩余天数</button>
      </div>}
      {day.isToday && confirm && <div className="summary-box">
        <p>只更换今天未完成的项目和后续安排。未确认餐次的备选餐厅可能清除，已完成记录和积分保留。</p>
        <div className="row gap"><button className="btn primary sm" onClick={() => { replanRemaining(); setConfirm(false) }}>确认重新规划</button>
          <button className="btn ghost sm" onClick={() => setConfirm(false)}>取消</button></div>
      </div>}
    </article>)}
    {previous && <details className="card cycle-review"><summary>上期回顾 · {previous.slice(5)} 至 {addDaysISO(previous, 6).slice(5)}</summary><Review start={previous} /></details>}
    <PastRecords before={start} />
    <CheckInModal open={open} onClose={() => setOpen(false)} />
  </div>
}
