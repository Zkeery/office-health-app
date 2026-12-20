import assert from 'node:assert/strict'
import test from 'node:test'
import { panelGesture, panelSnap } from '../src/services/panelGesture.ts'

test('把手上下拖动切换面板，小幅移动不改变展开状态', () => {
  for (const mode of ['closed', 'auto', 'expanded']) {
    assert.equal(panelSnap(mode, -30), 'expanded')
    assert.equal(panelSnap(mode, 30), 'closed')
    assert.equal(panelSnap(mode, 15), mode)
    assert.equal(panelSnap(mode, -15), mode)
    assert.equal(panelGesture(mode, true, 100, false)(1, -45), 'panel')
  }
})

test('短内容上滑不强撑空白，长列表在顶部可上滑展开、下滑收起', () => {
  assert.equal(panelGesture('auto', false, 0, false)(0, -55), 'list')
  assert.equal(panelGesture('auto', false, 0, true)(0, -55), 'panel')
  assert.equal(panelGesture('expanded', false, 0, true)(0, -55), 'list')
  for (const mode of ['auto', 'expanded']) {
    assert.equal(panelGesture(mode, false, 0, true)(0, 40), 'panel')
    assert.equal(panelGesture(mode, false, 60, true)(0, 40), 'list')
  }
})

test('保留轻触和横划，单个手势不会从列表中途切换到面板', () => {
  const horizontal = panelGesture('auto', false, 0, true)
  assert.equal(horizontal(3, 4), undefined)
  assert.equal(horizontal(30, 4), 'list')
  assert.equal(horizontal(30, 60), 'list')
  const scroll = panelGesture('expanded', false, 0, true)
  assert.equal(scroll(1, -20), 'list')
  assert.equal(scroll(1, 70), 'list')
})
