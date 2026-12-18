import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_STATE, readState, saveState } from '../src/store/storage.ts'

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
