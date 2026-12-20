import test from 'node:test'
import assert from 'node:assert/strict'
import { pinDrag, droppedPin } from '../src/services/pinDrag.ts'
import { nearbyScope } from '../src/services/mapQuery.ts'

const pointer = (clientX, clientY, pointerId = 1) => ({ clientX, clientY, pointerId })

test('点按轻微抖动和第二根手指不会移动基点，拖动保留按下时的偏移', () => {
  const drag = pinDrag(pointer(42, 95), { x: 38, y: 47 }, 300, 400)
  assert.equal(drag.move(pointer(44, 97)), null)
  assert.equal(drag.move(pointer(92, 135, 2)), null)
  assert.deepEqual(drag.move(pointer(92, 135)), { x: 88, y: 87 })
  assert.deepEqual(drag.move(pointer(42, 95)), { x: 38, y: 47 })
})

test('按住拖出画布时限制选点，不接收无效投影', () => {
  const drag = pinDrag(pointer(10, 20), { x: 12, y: 30 }, 320, 240)
  assert.deepEqual(drag.move(pointer(600, -20)), { x: 320, y: 0 })
  assert.deepEqual(drag.move(pointer(-12, 600)), { x: 0, y: 240 })
  const invalid = { containerToLngLat: () => ({ getLng: () => NaN, getLat: () => 1 }) }
  assert.equal(droppedPin(invalid, { x: 0, y: 0 }), null)
})

test('高德地图拖动产生独立手动点，不更改原设备定位、不继承设备精度', () => {
  const device = Object.freeze({ point: [1, 1], name: '我的位置', accuracy: 25 })
  const map = { containerToLngLat(pixel) {
    assert.deepEqual(pixel, [40, 80])
    return { getLng: () => 2, getLat: () => 3 }
  } }
  const draft = droppedPin(map, { x: 40, y: 80 })
  assert.deepEqual(draft, { name: '手动选点', point: [2, 3], manual: true })
  assert.equal(nearbyScope(device, null, false, false, map, false).center, device)
  assert.equal(nearbyScope(draft, null, false, false, map, false).center, draft)
})
