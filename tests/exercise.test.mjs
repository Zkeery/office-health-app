import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canFinish, currentSession, startTimer, tick } from '../src/store/exerciseSession.ts'

const date = '2026-09-09'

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
