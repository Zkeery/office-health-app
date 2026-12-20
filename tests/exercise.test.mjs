import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canFinish, currentSession, startTimer, tick, timerCue, timerStage } from '../src/store/exerciseSession.ts'
import { EXERCISES } from '../src/data/exercises.ts'
import { ExerciseBell } from '../src/services/exerciseBell.ts'
import { coachVoices, ExerciseVoice, voiceLine } from '../src/services/exerciseVoice.ts'

const date = '2026-09-09'

test('跟练按真实步骤报动作、时长、倒数与下一项，续练不重复布置次数', () => {
  for (const ex of EXERCISES) {
    let remaining = ex.durationMin * 60
    for (const [i, step] of ex.steps.entries()) {
      const line = voiceLine(ex, remaining, i ? 'change' : 'start')
      assert.ok(line.endsWith(step.instruction.replace(/\s+/g, '')))
      assert.ok(line.includes(step.seconds % 60 ? step.seconds + '秒' : step.seconds / 60 + '分钟'))
      remaining -= step.seconds
      assert.deepEqual([3, 2, 1].map(n => voiceLine(ex, remaining + n, 'count')), ['三', '二', '一'])
    }
    assert.equal(remaining, 0)
    assert.doesNotMatch(voiceLine(ex, 0, 'finish'), /下一项/)
  }
  const squat = EXERCISES.find(ex => ex.id === 'e8')
  assert.match(voiceLine(squat, 240, 'start'), /^深蹲20次，共4分钟。先做1分钟。/)
  assert.equal(voiceLine(squat, 165, 'resume'), '继续，还剩45秒。')
  assert.equal(voiceLine(squat, 62, 'resume'), '二')
  assert.match(voiceLine(squat, 0, 'finish', EXERCISES.at(-1)), /下一项，走廊快走，共10分钟。/)
})

test('仅选择本机普通话，支持切换音色、停止试听、丢弃迟到的中断及失败回调', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 5000 })
  for (const key of ['speechSynthesis', 'SpeechSynthesisUtterance']) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    })
  }
  const spoken = []
  const choices = [
    { name: '云端', localService: false, lang: 'zh-CN', default: true },
    { name: '英文', localService: true, lang: 'en-US' },
  ]
  globalThis.speechSynthesis = {
    getVoices: () => choices,
    speak: line => spoken.push(line),
    cancel: () => spoken.at(-1)?.onerror(),
  }
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
  const guide = new ExerciseVoice()
  let failures = 0, ended = 0
  const fail = () => failures++
  guide.say('开始', fail)
  assert.equal(failures, 1)
  assert.equal(spoken.length, 0)
  choices.push({ name: 'Flo', localService: true, lang: 'zh-CN' },
    { name: 'Tingting', localService: true, lang: 'zh-CN' })
  assert.deepEqual(coachVoices().map(v => v.name), ['Tingting', 'Flo'])
  guide.say('试听', fail, 'Flo', () => ended++)
  assert.equal(spoken[0].voice.name, 'Flo')
  spoken[0].onstart()
  guide.say('开始', fail)
  assert.equal(spoken.length, 1)
  t.mock.timers.tick(150)
  assert.equal(spoken[1].voice.name, 'Tingting')
  spoken[0].onerror()
  spoken[0].onend()
  spoken[1].onstart()
  t.mock.timers.tick(4000)
  assert.equal(ended, 0)
  assert.equal(failures, 1)
  guide.say('三', fail)
  guide.stop()
  t.mock.timers.tick(1000)
  assert.equal(spoken.length, 2)
  guide.say('二', fail)
  t.mock.timers.tick(900)
  spoken[2].onerror()
  assert.equal(failures, 2)
  t.mock.timers.tick(200)
  guide.say('结束', fail, undefined, () => ended++)
  spoken[3].onend()
  t.mock.timers.tick(4000)
  assert.equal(ended, 1)
  assert.equal(failures, 2)
})

test('铃声可中断，过期的音频授权不会补响，结束旋律自动释放资源', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else delete globalThis.AudioContext
  })
  const bell = new ExerciseBell()
  let failed = 0
  const fail = () => failed++
  globalThis.AudioContext = undefined
  bell.start(fail)
  assert.equal(failed, 1)
  let allow
  const contexts = [], notes = []
  globalThis.AudioContext = class {
    constructor() { contexts.push(this) }
    state = contexts.length ? 'running' : 'suspended'
    currentTime = 1
    resume() { return new Promise(resolve => { allow = resolve }) }
    async close() { this.state = 'closed' }
    createOscillator() {
      return { frequency: {}, connect() {}, disconnect() {}, stop() {}, start() { notes.push(this) } }
    }
    createGain() {
      return { connect() {}, disconnect() {}, gain: {
        setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
      } }
    }
  }
  bell.start(fail)
  bell.stop()
  bell.start(fail)
  allow()
  await Promise.resolve()
  assert.equal(notes.length, 1)
  assert.equal(failed, 1)
  bell.play('count')
  bell.play('change')
  bell.play('finish')
  assert.equal(notes.length, 7)
  notes.at(-1).onended()
  assert.equal(bell.play('count'), false)
  assert.ok(contexts.every(context => context.state === 'closed'))
})

test('每个动作按实际步骤倒计时，最后三秒、切换和结束各响一次', () => {
  for (const ex of EXERCISES) {
    let current = startTimer(ex.id, date, ex.durationMin, 0)
    let elapsed = 0
    ex.steps.forEach((step, index) => {
      for (let left = step.seconds; left > 0; left--) {
        assert.deepEqual(timerStage(ex.steps, current.remaining), { index, left, instruction: step.instruction })
        const next = tick(current, ++elapsed * 1000)
        const cue = left === 1 ? index === ex.steps.length - 1 ? 'finish' : 'change' : left <= 4 ? 'count' : null
        assert.equal(timerCue(current, next, ex.steps), cue)
        assert.equal(timerCue(next, next, ex.steps), null)
        current = next
      }
    })
    assert.equal(current.remaining, 0)
    assert.equal(timerStage(ex.steps, 0), null)
    assert.equal(canFinish(current, ex.id, 'timer'), true)
  }
})

test('暂停、继续、结束本次、跨日和其他标签页完成不触发计时铃；跳秒不补响', () => {
  const { steps } = EXERCISES.find(ex => ex.id === 'e8')
  const start = startTimer('e8', date, 4, 0)
  const last = tick(start, 57000)
  const paused = { ...last, deadline: null }
  assert.equal(timerCue(last, paused, steps), null)
  assert.equal(timerCue(paused, { ...last, deadline: 280000 }, steps), null)
  assert.equal(timerCue(last, null, steps), null)
  assert.equal(timerCue(last, currentSession(last, '2026-09-10', []), steps), null)
  assert.equal(timerCue(last, currentSession(last, date, ['e8']), steps), null)
  assert.equal(timerCue(start, tick(start, 123000), steps), 'change')
  assert.equal(timerCue(start, tick(start, 260000), steps), 'finish')
})

test('开始运动后替换补记状态，计时和补记不能互相确认', () => {
  let session = { mode: 'manual', id: 'e1', date }
  assert(canFinish(session, 'e1', 'manual'))
  session = startTimer('e2', date, 2, 1000)
  assert(!canFinish(session, 'e1', 'manual'))
  assert(!canFinish(session, 'e2', 'manual'))
  assert(!canFinish(session, 'e2', 'timer'))
  assert.equal(tick(session, 61000).remaining, 60)
  const paused = { ...session, deadline: null }
  assert.equal(tick(paused, 121000), paused)
  const ended = tick(session, 121000)
  assert(canFinish(ended, 'e2', 'timer'))
  assert(!canFinish(ended, 'e2', 'manual'))
})

test('跨标签完成或跨日释放运动状态，其他运动完成不打断计时', () => {
  for (const session of [startTimer('e1', date, 2, 1000), { mode: 'manual', id: 'e1', date }]) {
    assert.equal(currentSession(session, date, ['e1']), null)
    assert.equal(currentSession(session, '2026-09-10', []), null)
    assert.equal(currentSession(session, date, ['e2']), session)
  }
})
