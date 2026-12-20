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

type Step = { seconds: number; instruction: string }

export function timerStage(steps: Step[], remaining: number) {
  if (remaining <= 0) return null
  let after = 0
  for (let index = steps.length - 1; index >= 0; index--) {
    const step = steps[index]
    if (remaining <= after + step.seconds) return { index, instruction: step.instruction, left: remaining - after }
    after += step.seconds
  }
  return null
}

export function timerCue(previous: Session, current: Session, steps: Step[]) {
  if (previous?.mode !== 'timer' || !previous.deadline || current?.mode !== 'timer' ||
    previous.id !== current.id || previous.date !== current.date || current.remaining >= previous.remaining) return null
  if (!current.remaining) return 'finish'
  if (current.deadline !== previous.deadline) return null
  const stage = timerStage(steps, current.remaining)
  if (!stage) return null
  // A delayed browser tick should emit only the currently relevant cue.
  if (stage.left <= 3) return 'count'
  return stage.index !== timerStage(steps, previous.remaining)?.index ? 'change' : null
}
