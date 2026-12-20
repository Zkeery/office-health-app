import { ExerciseTitle } from '../components/ExerciseTitle'
import { StudioHeader } from '../components/StudioHeader'
import { useEffect, useRef, useState } from 'react'
import { EXERCISES, getExercise } from '../data/exercises'
import type { ExerciseItem } from '../types'
import { useApp } from '../store/AppContext'
import { todayISO } from '../data/meals'
import { canFinish, currentSession, startTimer, tick, timerCue, timerStage, type Session } from '../store/exerciseSession'
import { ExerciseBell } from '../services/exerciseBell'
import { coachVoices, ExerciseVoice, voiceLine } from '../services/exerciseVoice'

const soundKey = 'office-health.exercise-sound'
type Sound = 'voice' | `voice:${string}` | 'bell' | 'off'
const voiceName = (mode: Sound) => mode.startsWith('voice:') ? mode.slice(6) : undefined
function savedSound(): Sound {
  try {
    const value = localStorage.getItem(soundKey)
    if (value === 'on' || value === 'bell') return 'bell'
    if (value === 'off') return 'off'
    if (value?.startsWith('voice:')) return value as Sound
  } catch { /* Use the default without storage. */ }
  return 'voice'
}
const clock = (seconds: number) => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')

function VoicePreview({ sound, preview }: { sound: Sound; preview: ExerciseVoice }) {
  const [state, setState] = useState<'idle' | 'playing' | 'failed'>('idle')
  return <>
    <button type="button" className="voice-preview" onClick={() => {
      if (state === 'playing') {
        preview.stop()
        setState('idle')
        return
      }
      setState('playing')
      preview.say('三，二，一。接下来，靠墙静蹲，30秒。保持自然呼吸。',
        () => setState('failed'), voiceName(sound), () => setState('idle'))
    }}>{state === 'playing' ? '停止' : state === 'failed' ? '重试' : '试听'}</button>
    {state === 'failed' && <small role="status">中文语音暂不可用，计时将尝试铃声。</small>}
  </>
}

export function Exercise() {
  const { todayCompletedExercises, completeExercise, swapExercise, weekPlans } = useApp()
  const [activity, setSession] = useState<Session>(null)
  const [bell] = useState(() => new ExerciseBell())
  const [voice] = useState(() => new ExerciseVoice())
  const [sound, setSound] = useState(savedSound)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [audioIssue, setAudioIssue] = useState<'fallback' | 'unavailable' | null>(null)
  const previous = useRef<Session>(null)
  const session = currentSession(activity, todayISO(), todayCompletedExercises)
  // Drop a stale timer or manual entry when another tab records the same exercise.
  if (session !== activity) setSession(session)
  const running = session?.mode === 'timer' && session.deadline !== null
  const planned = weekPlans.find(day => day.isToday)?.exerciseIds ?? []
  const next = session && planned.includes(session.id)
    ? planned.map(getExercise).find(item => item && item.id !== session.id && !todayCompletedExercises.includes(item.id))
    : undefined
  const enableAudio = (mode: Sound, ex?: ExerciseItem, remaining?: number) => {
    voice.stop()
    bell.stop()
    setAudioIssue(null)
    if (mode === 'off' || !ex) return
    const startBell = () => bell.start(() => setAudioIssue('unavailable'))
    if (mode === 'bell') return startBell()
    voice.say(voiceLine(ex, remaining ?? ex.durationMin * 60, remaining ? 'resume' : 'start'), () => {
      setAudioIssue('fallback')
      startBell()
    }, voiceName(mode))
  }
  const selected = sound.startsWith('voice') && voices.length
    ? 'voice:' + (voices.find(v => v.name === voiceName(sound)) ?? voices[0]).name
    : sound.startsWith('voice') ? 'voice' : sound
  const soundButton = <select className="exercise-sound" aria-label="运动提醒" value={selected}
    onFocus={() => setVoices(coachVoices())}
    onChange={event => {
      const mode = event.target.value as Sound
      setSound(mode)
      try { localStorage.setItem(soundKey, mode) } catch { /* Page-only preference. */ }
      if (running) enableAudio(mode, getExercise(session.id), session.remaining)
      else enableAudio(mode)
    }}>
    {!voices.length && <option value="voice">语音提醒</option>}
    {voices.map(v => <option key={v.name} value={'voice:' + v.name}>
      语音 · {v.name.replace(/\s*[(（].*$/, '').replace(/Tingting/i, '婷婷')}
    </option>)}
    <option value="bell">仅铃声</option>
    <option value="off">静音</option>
  </select>
  useEffect(() => {
    const refresh = () => setVoices(coachVoices())
    window.speechSynthesis?.addEventListener('voiceschanged', refresh)
    refresh()
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', refresh)
      voice.stop()
      bell.stop()
    }
  }, [voice, bell])
  useEffect(() => {
    const last = previous.current
    previous.current = session
    if (session?.mode !== 'timer' || sound === 'off' || audioIssue === 'unavailable' || (!running && session.remaining > 0)) {
      voice.stop()
      bell.stop()
      return
    }
    const ex = getExercise(session.id)
    if (!ex) return
    const cue = timerCue(last, session, ex.steps)
    if (!cue) return
    if (sound.startsWith('voice') && !audioIssue) {
      voice.say(voiceLine(ex, session.remaining, cue, next), () => {
        setAudioIssue('fallback')
        bell.start(() => setAudioIssue('unavailable'), cue)
      }, voiceName(sound))
    } else if (!bell.play(cue)) { bell.stop(); setAudioIssue('unavailable') }
  }, [session, running, sound, audioIssue, voice, bell, next])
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
  const replacements = EXERCISES.filter(item => !planned.includes(item.id) && !todayCompletedExercises.includes(item.id))
  const groups = [
    { title: '今日计划', items: planned.flatMap(id => EXERCISES.filter(ex => id === ex.id)) },
    { title: '更多动作', items: EXERCISES.filter(ex => !planned.includes(ex.id)) },
  ]
  return <div className="page studio-page exercise-page">
    <div className="exercise-heading">
      <StudioHeader eyebrow={<>{todayISO()}</>} title="碎片运动" description={<>今日完成 {todayCompletedExercises.length} 项 · 计时包含热身和休息，离开本页会结束计时。</>} />
      {session?.mode !== 'timer' && <div className="exercise-sound-controls">
        {sound.startsWith('voice') && <VoicePreview key={sound} sound={sound} preview={voice} />}
        {soundButton}
      </div>}
    </div>
    {groups.filter(group => group.items.length).map(group => <section className="section" key={group.title}>
      <div className="section-head"><h2>{group.title}</h2><span className="muted sm">{group.items.filter(ex => todayCompletedExercises.includes(ex.id)).length} / {group.items.length} 项已完成</span></div>
      <div className="stack">{group.items.map(ex => {
          const done = todayCompletedExercises.includes(ex.id)
          const active = session?.mode === 'timer' && session.id === ex.id ? session : null
          const elapsed = ex.durationMin * 60 - (active?.remaining ?? ex.durationMin * 60)
          const stage = active && timerStage(ex.steps, active.remaining)
          return <article id={ex.id} key={ex.id} className={`ex-card ${done ? 'done' : ''}`}>
            <div className="ex-card-top"><span className="ex-ico lg">{ex.icon}</span><div className="grow"><div className="row between"><h3><ExerciseTitle exercise={ex} /></h3><span className="pill">{ex.category}</span></div><p className="muted sm">{ex.durationMin} 分钟 · 约 {ex.calories} kcal（估算）</p></div></div>
            <details><summary>动作说明与步骤</summary><p className="ex-desc">{ex.description}</p><ol>{ex.steps.map((step, i) => <li key={i}>{step.seconds} 秒：{step.instruction}</li>)}</ol></details>
            {active && <div className="timer-bar">
              <div className="timer-top">
                <span role="status">{!active.remaining ? '计时结束，请确认实际完成' : active.deadline ? '总剩余时间' : '已暂停'}</span>
                {active.remaining > 0 && soundButton}
              </div>
              <div className="timer-numbers">
                <strong role="timer">{clock(active.remaining)}</strong>
                {stage && <span>第 {stage.index + 1}/{ex.steps.length} 步 · 剩 {clock(stage.left)}</span>}
              </div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${elapsed / (ex.durationMin * 60) * 100}%` }} /></div>
              {stage && <p aria-live="polite">{stage.instruction}</p>}
              {audioIssue && active.remaining > 0 && <div className="timer-top">
                <small role="status">{audioIssue === 'fallback' ? '本机中文语音暂不可用，已改用铃声。' : '声音暂不可用，请检查浏览器声音设置。'}</small>
                {running && <button className="btn ghost sm" onClick={() => enableAudio(sound, ex, active.remaining)}>重试声音</button>}
              </div>}
            </div>}
            <div className="row gap wrap">
              {done ? <span className="pill ok">今日已完成</span> : <>
                {!session && planned.includes(ex.id) && replacements.length > 0 && <select className="swap-action" aria-label={'仅今天更换 ' + ex.name}
                  value="" onChange={event => swapExercise(ex.id, event.target.value)}>
                  <option value="" disabled>换动作</option>
                  {replacements.map(item =>
                    <option key={item.id} value={item.id}><ExerciseTitle exercise={item} /> · {item.durationMin} 分钟</option>)}
                </select>}
                {!active && <button className="btn primary sm" disabled={session?.mode === 'timer'} onClick={() => {
                  enableAudio(sound, ex)
                  setSession(startTimer(ex.id, todayISO(), ex.durationMin, Date.now()))
                }}>开始计时</button>}
                {active && active.remaining > 0 && <button className="btn ghost sm" onClick={() => {
                  if (!active.deadline) enableAudio(sound, ex, active.remaining)
                  setSession({ ...active, remaining: active.deadline ? Math.max(0, Math.ceil((active.deadline - Date.now()) / 1000)) : active.remaining, deadline: active.deadline ? null : Date.now() + active.remaining * 1000 })
                }}>{active.deadline ? '暂停' : '继续'}</button>}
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
