import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { panelGesture, panelSnap, type PanelMode } from '../services/panelGesture'

type Props = {
  mode: PanelMode
  onChange: (mode: PanelMode) => void
  results: RefObject<HTMLElement | null>
  children: ReactNode
}

export function MapSheet({ mode, onChange, results, children }: Props) {
  const handle = useRef<HTMLButtonElement>(null)
  const suppressClick = useRef(false)

  useEffect(() => {
    const grip = handle.current
    const list = results.current
    const sheet = grip?.parentElement
    const canvas = sheet?.parentElement
    if (!grip || !list || !sheet || !canvas) return

    const begin = (x: number, y: number, fromHandle: boolean, id: number) => {
      suppressClick.current = false
      return {
        x, y, id, fromHandle, height: sheet.offsetHeight, dy: 0,
        owner: panelGesture(mode, fromHandle, list.scrollTop, list.scrollHeight > list.clientHeight + 1),
      }
    }
    let drag: ReturnType<typeof begin> | null = null
    const move = (x: number, y: number) => {
      if (!drag || drag.owner(x - drag.x, y - drag.y) !== 'panel') return false
      drag.dy = y - drag.y
      suppressClick.current = true
      sheet.classList.add('dragging')
      canvas.style.setProperty('--sheet-row', `clamp(36px, ${drag.height - drag.dy}px, var(--sheet-max))`)
      return true
    }
    const end = (cancel = false) => {
      const active = drag
      drag = null
      sheet.classList.remove('dragging')
      canvas.style.removeProperty('--sheet-row')
      if (active && !cancel && active.dy) onChange(panelSnap(mode, active.dy))
    }
    const down = (e: PointerEvent) => {
      if (drag || !e.isPrimary || e.button !== 0) return
      grip.setPointerCapture(e.pointerId)
      drag = begin(e.clientX, e.clientY, true, e.pointerId)
    }
    const pointerMove = (e: PointerEvent) => {
      if (drag?.fromHandle && drag.id === e.pointerId) move(e.clientX, e.clientY)
    }
    const release = (e: PointerEvent) => {
      if (!drag?.fromHandle || drag.id !== e.pointerId) return
      if (e.type === 'pointerup') pointerMove(e)
      end(e.type !== 'pointerup')
    }
    // Native list scrolling stays enabled except for a vertical pull from the top.
    const touchStart = (e: TouchEvent) => {
      if (!grip.offsetHeight || drag?.fromHandle) return
      if (e.touches.length !== 1) { end(true); return }
      const t = e.touches[0]
      drag = begin(t.clientX, t.clientY, false, t.identifier)
    }
    const touchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!drag || drag.fromHandle || !t || t.identifier !== drag.id) return
      if (!e.cancelable) { end(true); return }
      if (move(t.clientX, t.clientY)) e.preventDefault()
    }
    const touchEnd = (e: TouchEvent) => {
      if (drag && !drag.fromHandle) end(e.type === 'touchcancel')
    }
    const listeners = new AbortController()
    const { signal } = listeners
    grip.addEventListener('pointerdown', down, { signal })
    grip.addEventListener('pointermove', pointerMove, { signal })
    grip.addEventListener('pointerup', release, { signal })
    grip.addEventListener('pointercancel', release, { signal })
    grip.addEventListener('lostpointercapture', release, { signal })
    list.addEventListener('touchstart', touchStart, { passive: true, signal })
    list.addEventListener('touchmove', touchMove, { passive: false, signal })
    list.addEventListener('touchend', touchEnd, { signal })
    list.addEventListener('touchcancel', touchEnd, { signal })
    return () => { listeners.abort(); end(true) }
  }, [mode, onChange, results])

  return <div className="map-sheet">
    <button ref={handle} type="button" className="sheet-grip" aria-controls="location-panel"
      aria-expanded={mode !== 'closed'} aria-label={mode === 'expanded' ? '下滑收起面板' : '上滑展开面板'}
      onKeyDown={e => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          onChange(e.key === 'ArrowUp' ? 'expanded' : 'closed')
        }
      }}
      onClick={e => {
        if (!e.detail || !suppressClick.current) onChange(mode === 'expanded' ? 'closed' : 'expanded')
      }}><span /></button>
    {children}
  </div>
}
