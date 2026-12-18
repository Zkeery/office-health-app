type Manual = { mode: 'manual'; id: string; date: string }
type Timer = { mode: 'timer'; id: string; date: string; remaining: number; deadline: number | null }
export type Session = Manual | Timer | null

export function startTimer(id: string, date: string, minutes: number, now: number): Timer {
  return { mode: 'timer', id, date, remaining: minutes * 60, deadline: now + minutes * 60000 }
}

export function currentSession(session: Session, date: string, completed: string[]): Session {
  if (!session || session.date !== date || completed.includes(session.id)) return null
  return session
}

export function canFinish(session: Session, id: string, mode: 'manual' | 'timer') {
  return session?.id === id && session.mode === mode && (session.mode === 'manual' || session.remaining === 0)
}

export function tick(session: Session, now: number): Session {
  if (session?.mode !== 'timer' || !session.deadline) return session
  const remaining = Math.max(0, Math.ceil((session.deadline - now) / 1000))
  if (remaining === session.remaining) return session
  return { ...session, remaining, deadline: remaining ? session.deadline : null }
}
