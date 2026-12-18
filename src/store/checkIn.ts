import type { AppPersisted, CheckInRecord } from '../types'

export function checkInPoints(isMember: boolean) {
  return isMember ? 40 : 20
}

export function recordCheckIn(state: AppPersisted, record: CheckInRecord, today: string): AppPersisted {
  if (record.date !== today || state.checkIns.some(entry => entry.date === today)) return state
  const moved = (state.completedExercises[today]?.length ?? 0) > 0 || record.moved
  return {
    ...state,
    points: state.points + checkInPoints(state.isMember),
    checkIns: [...state.checkIns, { ...record, moved }],
  }
}
