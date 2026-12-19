import { ExerciseTitle } from '../components/ExerciseTitle'
import { StudioHeader } from '../components/StudioHeader'
import { useEffect, useState } from 'react'
import { EXERCISES } from '../data/exercises'
import { useApp } from '../store/AppContext'
import { todayISO } from '../data/meals'
import { canFinish, currentSession, startTimer, tick, type Session } from '../store/exerciseSession'

export function Exercise() {
  const { todayCompletedExercises, completeExercise, swapExercise, weekPlans } = useApp()
  const [activity, setSession] = useState<Session>(null)
  const session = currentSession(activity, todayISO(), todayCompletedExercises)
  // Drop a stale timer or manual entry when another tab records the same exercise.
  if (session !== activity) setSession(session)
  const running = session?.mode === 'timer' && session.deadline !== null
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setSession(current => tick(current, Date.now())), 200)
    return () => window.clearInterval(timer)
  }, [running])
  const finish = (id: string, mode: 'manual' | 'timer') => {
    if (!canFinish(currentSession(session, todayISO(), todayCompletedExercises), id, mode)) return
    completeExercise(id)
    setSession(null)
  }
  const planned = weekPlans.find(day => day.isToday)?.exerciseIds ?? []
  const replacements = EXERCISES.filter(item => !planned.includes(item.id) && !todayCompletedExercises.includes(item.id))
  const groups = [
    { title: '今日计划', items: planned.flatMap(id => EXERCISES.filter(ex => id === ex.id)) },
    { title: '更多动作', items: EXERCISES.filter(ex => !planned.includes(ex.id)) },
  ]
  return <div className="page studio-page exercise-page">
    <StudioHeader eyebrow={<>{todayISO()}</>} title="碎片运动" description={<>今日完成 {todayCompletedExercises.length} 项 · 计时包含热身和休息，离开本页会结束计时。</>} />
    {groups.filter(group => group.items.length).map(group => <section className="section" key={group.title}>
      <div className="section-head"><h2>{group.title}</h2><span className="muted sm">{group.items.filter(ex => todayCompletedExercises.includes(ex.id)).length} / {group.items.length} 项已完成</span></div>
      <div className="stack">{group.items.map(ex => {
          const done = todayCompletedExercises.includes(ex.id)
          const active = session?.mode === 'timer' && session.id === ex.id ? session : null
          const elapsed = ex.durationMin * 60 - (active?.remaining ?? ex.durationMin * 60)
          let end = 0
          const stage = ex.steps.find(step => { end += step.seconds; return elapsed < end })
          return <article id={ex.id} key={ex.id} className={`ex-card ${done ? 'done' : ''}`}>
            <div className="ex-card-top"><span className="ex-ico lg">{ex.icon}</span><div className="grow"><div className="row between"><h3><ExerciseTitle exercise={ex} /></h3><span className="pill">{ex.category}</span></div><p className="muted sm">{ex.durationMin} 分钟 · 约 {ex.calories} kcal（估算）</p></div></div>
            <details><summary>动作说明与步骤</summary><p className="ex-desc">{ex.description}</p><ol>{ex.steps.map((step, i) => <li key={i}>{step.seconds} 秒：{step.instruction}</li>)}</ol></details>
            {active && <div className="timer-bar"><p>{active.remaining === 0 ? '计时结束，请确认实际完成' : `${active.deadline ? '进行中' : '已暂停'} · 剩余 ${Math.floor(active.remaining / 60)}:${String(active.remaining % 60).padStart(2, '0')}`}</p><p>{stage?.instruction}</p><div className="progress-track"><div className="progress-fill" style={{ width: `${elapsed / (ex.durationMin * 60) * 100}%` }} /></div></div>}
            <div className="row gap wrap">
              {done ? <span className="pill ok">今日已完成</span> : <>
                {!session && planned.includes(ex.id) && replacements.length > 0 && <select className="swap-action" aria-label={'仅今天更换 ' + ex.name}
                  value="" onChange={event => swapExercise(ex.id, event.target.value)}>
                  <option value="" disabled>换动作</option>
                  {replacements.map(item =>
                    <option key={item.id} value={item.id}><ExerciseTitle exercise={item} /> · {item.durationMin} 分钟</option>)}
                </select>}
                {!active && <button className="btn primary sm" disabled={session?.mode === 'timer'} onClick={() => setSession(startTimer(ex.id, todayISO(), ex.durationMin, Date.now()))}>开始计时</button>}
                {active && active.remaining > 0 && <button className="btn ghost sm" onClick={() => setSession({ ...active, remaining: active.deadline ? Math.max(0, Math.ceil((active.deadline - Date.now()) / 1000)) : active.remaining, deadline: active.deadline ? null : Date.now() + active.remaining * 1000 })}>{active.deadline ? '暂停' : '继续'}</button>}
                {active && <button className="btn ghost sm" onClick={() => setSession(null)}>结束本次</button>}
                {active?.remaining === 0 && <button className="btn primary sm" disabled={active.date !== todayISO()} onClick={() => finish(ex.id, 'timer')}>确认完成</button>}
                {!active && !session && <button className="btn ghost sm" onClick={() => setSession({ mode: 'manual', id: ex.id, date: todayISO() })}>补记已做运动</button>}
              </>}
            </div>
            {session?.mode === 'manual' && session.id === ex.id && !done && <div className="summary-box"><p>仅当你今天已自行完成「<ExerciseTitle exercise={ex} />」时补记。补记与计时完成共用每日一次积分，不会重复奖励。</p><button className="btn primary sm" onClick={() => finish(ex.id, 'manual')}>我已完成，记录一次</button><button className="btn ghost sm" onClick={() => setSession(null)}>取消</button></div>}
          </article>
        })}</div>
    </section>)}
  </div>
}
