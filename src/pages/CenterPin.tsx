import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { Center } from '../services/nearby'
import { droppedPin, pinDrag } from '../services/pinDrag'

type Props = {
  mapRef: RefObject<AMap.Map | null>
  center: Center
  disabled: boolean
  editing: boolean
  manual: boolean
  onEdit: (point?: Center) => void
}

// A sibling of the map isolates pin gestures from the SDK's pan and pinch handlers.
export function CenterPin({ mapRef, center, disabled, editing, manual, onEdit }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const drag = useRef<ReturnType<typeof pinDrag> | null>(null)
  const suppressClick = useRef(false)
  const label = manual ? (editing ? '待确认的手动选点' : '手动校正点') : 'accuracy' in center ? '设备估算位置' : '搜索中心'

  function moveTo(node: HTMLElement, pixel: { x: number; y: number }) {
    node.style.transform = `translate(${pixel.x}px, ${pixel.y}px) translate(-50%, -50%)`
  }

  useLayoutEffect(() => {
    const map = mapRef.current
    const node = button.current
    if (!map || !node) return
    const sync = () => {
      if (!drag.current) moveTo(node, map.lngLatToContainer(center.point))
    }
    const events = ['mapmove', 'zoomchange', 'moveend'] as const
    // The SDK can emit resize before it has updated its projection.
    let frame = 0
    const resize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const stage = node.parentElement
        if (!stage || drag.current) return
        const { x, y } = map.lngLatToContainer(center.point)
        if (x < 0 || y < 0 || x > stage.clientWidth || y > stage.clientHeight) map.setCenter(center.point, true)
        sync()
      })
    }
    map.on('resize', resize)
    events.forEach(event => map.on(event, sync))
    sync()
    return () => {
      map.off('resize', resize)
      cancelAnimationFrame(frame)
      events.forEach(event => map.off(event, sync))
    }
  }, [center, mapRef])

  function start(event: PointerEvent<HTMLButtonElement>) {
    const node = event.currentTarget
    const stage = node.parentElement
    const map = mapRef.current
    if (!stage || !map || disabled || drag.current || !event.isPrimary || event.button !== 0) return
    node.setPointerCapture(event.pointerId)
    suppressClick.current = false
    drag.current = pinDrag(event, map.lngLatToContainer(center.point), stage.clientWidth, stage.clientHeight)
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const pixel = drag.current?.move(event)
    if (!pixel) return
    event.currentTarget.classList.add('dragging')
    moveTo(event.currentTarget, pixel)
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current
    const map = mapRef.current
    if (!active || active.id !== event.pointerId || !map) return
    drag.current = null
    const node = event.currentTarget
    node.classList.remove('dragging')
    const pixel = event.type === 'pointerup' && !disabled ? active.move(event) : null
    suppressClick.current = !!pixel || event.type !== 'pointerup'
    moveTo(node, map.lngLatToContainer(center.point))
    if (!pixel) return
    const point = droppedPin(map, pixel)
    if (point) onEdit(point)
  }

  return <button ref={button} type="button" disabled={disabled}
    className={`center-pin${manual ? ' manual' : ''}`}
    title={label + ' · 拖动校正'} aria-label={label + '，可拖动或点击校正'}
    onPointerDown={start} onPointerMove={move} onPointerUp={finish}
    onPointerCancel={finish} onLostPointerCapture={finish}
    onClick={event => { if (!editing && (!event.detail || !suppressClick.current)) onEdit() }}>
    <span className="search-center-dot" />
  </button>
}
