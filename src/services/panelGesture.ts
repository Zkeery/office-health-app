export type PanelMode = 'closed' | 'auto' | 'expanded'

// A gesture belongs either to the sheet or to the scrollable list until release.
export function panelGesture(mode: PanelMode, fromHandle: boolean, scrollTop: number, hasOverflow: boolean) {
  let owner: 'panel' | 'list' | undefined
  return (dx: number, dy: number) => {
    if (!owner && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
      const canResize = fromHandle || (scrollTop <= 0 && (dy > 0 || (mode === 'auto' && hasOverflow)))
      owner = canResize && Math.abs(dy) > Math.abs(dx) ? 'panel' : 'list'
    }
    return owner
  }
}

export function panelSnap(mode: PanelMode, dy: number): PanelMode {
  if (dy >= 30) return 'closed'
  if (dy <= -30) return 'expanded'
  return mode
}
