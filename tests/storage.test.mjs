import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_STATE, readState, reconcileState, saveState } from '../src/store/storage.ts'

function mockStorage(t, storage) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
}

test('配额不足不会抛出异常或清理历史，恢复后可保存完整记录', t => {
  let full = true
  let raw = JSON.stringify(DEFAULT_STATE)
  mockStorage(t, {
    getItem: () => raw,
    setItem(_, value) {
      if (full) throw new DOMException('full', 'QuotaExceededError')
      raw = value
    },
  })
  const current = { ...DEFAULT_STATE, points: 80, mealHistory: [{ date: '2026-09-09' }] }
  assert.equal(saveState(current), false)
  assert.deepEqual(readState(), DEFAULT_STATE)
  assert.equal(current.mealHistory.length, 1)
  full = false
  assert(saveState(current))
  assert.deepEqual(readState(), current)
})

test('区分空记录与损坏记录，拒绝存储权限时可安全降级', t => {
  let raw = null
  mockStorage(t, { getItem: () => raw, setItem() { throw new DOMException('denied', 'SecurityError') } })
  assert.deepEqual(readState(), DEFAULT_STATE)
  raw = '{'
  assert.equal(readState(), null)
  assert.equal(saveState(DEFAULT_STATE), false)
  assert.equal(raw, '{')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied') } })
  assert.equal(readState(), null)
  assert.equal(saveState(DEFAULT_STATE), false)
})

test('跨页重试保留独立的用餐、运动和各自积分，不重复加分', () => {
  const date = '2026-12-18'
  const base = { ...DEFAULT_STATE, onboarded: true, points: 10, todayMeals: { date, confirmed: { breakfast: true } } }
  const draft = { ...base, points: 20, todayMeals: { date, confirmed: { breakfast: true, lunch: true } } }
  const saved = { ...base, points: 25, completedExercises: { [date]: ['e1'] } }
  const merged = reconcileState(base, draft, saved)
  assert.deepEqual(merged, { ...draft, completedExercises: saved.completedExercises, points: 35 })
  assert.equal(reconcileState(base, draft, structuredClone(draft)), draft)
  assert.equal(reconcileState(merged, merged, saved), saved)
})

test('重试遇到冲突、重置或跨日时不覆盖其他页面的记录', () => {
  const base = { ...DEFAULT_STATE, onboarded: true, profile: { dailyBudget: 60 } }
  const draft = { ...base, profile: { dailyBudget: 80 } }
  assert.equal(reconcileState(base, draft, { ...base, profile: { dailyBudget: 90 } }), null)
  assert.equal(reconcileState(base, draft, DEFAULT_STATE), null)
  assert.equal(reconcileState(base, draft, { ...base, todayMeals: { date: '2026-12-19' } }), null)
})

test('旧数据缺少周期可直接读取，损坏的七日顺序不能覆盖原记录', t => {
  let raw = JSON.stringify({onboarded:true, points:85})
  mockStorage(t,{getItem:()=>raw})
  assert.equal(readState().cycle,null)
  assert.equal(readState().points,85)
  const days = Array.from({ length:7 },(_,i)=>({date:'2026-09-0'+(i+1),exerciseIds:['e1','e2'],dietFocus:'测试'}))
  const value = {cycle:{start:days[0].date,days},points:85}
  raw = JSON.stringify(value)
  assert.deepEqual(readState().cycle,value.cycle)
  days[1].date = days[0].date
  raw = JSON.stringify(value)
  assert.equal(readState(),null)
  assert.equal(JSON.parse(raw).points,85)
})
