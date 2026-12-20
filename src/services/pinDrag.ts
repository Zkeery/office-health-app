import { manualPreview } from './deviceLocation.ts'

type Pointer = { clientX: number; clientY: number; pointerId: number }
type Pixel = { x: number; y: number }

// Keep the offset from the original hit point, including taps on the outer touch target.
export function pinDrag(start: Pointer, origin: Pixel, width: number, height: number) {
  let moved = false
  return {
    id: start.pointerId,
    move(next: Pointer) {
      if (next.pointerId !== start.pointerId) return null
      const dx = next.clientX - start.clientX
      const dy = next.clientY - start.clientY
      if (!moved && Math.hypot(dx, dy) < 4) return null
      moved = true
      return {
        x: Math.max(0, Math.min(width, origin.x + dx)),
        y: Math.max(0, Math.min(height, origin.y + dy)),
      }
    },
  }
}

// AMap container coordinates are already in the map's coordinate system.
export function droppedPin(map: Pick<AMap.Map, 'containerToLngLat'>, pixel: Pixel) {
  const location = map.containerToLngLat([pixel.x, pixel.y])
  return location && manualPreview([location.getLng(), location.getLat()])
}
