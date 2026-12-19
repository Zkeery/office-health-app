import type { AppPersisted, PlanDay } from '../types'

export const STORAGE_KEY = 'gongwei-xingdong-v1'

export const DEFAULT_STATE: AppPersisted = {
  cycle: null,
  onboarded: false,
  profile: null,
  isMember: false,
  points: 0,
  checkIns: [],
  todayMeals: null,
  mealHistory: [],
  completedExercises: {},
  weeklyCheckInTarget: 7,
}

// A failed read must not cause a blank state to overwrite the existing record.
export function readState(): AppPersisted | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return { ...DEFAULT_STATE }
    const saved = JSON.parse(raw)
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null
    const cycle = saved.cycle
    if (cycle != null && (typeof cycle.start !== 'string' || !Array.isArray(cycle.days) ||
      cycle.days.length !== 7 || cycle.start !== cycle.days[0]?.date ||
      cycle.days.some((d: PlanDay, i: number) =>
        typeof d?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
        Date.parse(d.date) !== Date.parse(cycle.start) + i * 86400000 ||
        typeof d.dietFocus !== 'string' || !Array.isArray(d.exerciseIds) || d.exerciseIds.length !== 2 ||
        new Set(d.exerciseIds).size !== 2 || d.exerciseIds.some(id => typeof id !== 'string') ||
        (d.menu && (d.menu.date !== d.date || !d.menu.confirmed))))) return null
    return { ...DEFAULT_STATE, ...saved }
  } catch {
    return null
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Compare against the last successful save, not the state at the time of retry.
// Only combine independent changes. A reset or overlapping edit needs review.
export function reconcileState(base: AppPersisted, draft: AppPersisted, saved: AppPersisted): AppPersisted | null {
  if (same(draft, saved) || same(base, saved)) return draft
  if (same(base, draft)) return saved
  if (!base.onboarded || !draft.onboarded || !saved.onboarded) return null
  if (base.todayMeals?.date !== draft.todayMeals?.date || base.todayMeals?.date !== saved.todayMeals?.date) return null

  if ((!same(base.cycle, draft.cycle) && !same(base.completedExercises, saved.completedExercises)) ||
      (!same(base.cycle, saved.cycle) && !same(base.completedExercises, draft.completedExercises))) return null

  const merged = { ...saved }
  for (const key of Object.keys(DEFAULT_STATE) as (keyof AppPersisted)[]) {
    if (key === 'points' || same(draft[key], base[key])) continue
    if (!same(saved[key], base[key])) return null
    Object.assign(merged, { [key]: draft[key] })
  }
  // Rewards were calculated at action time. Do not apply the current membership multiplier again.
  merged.points += draft.points - base.points
  return merged
}

export function saveState(state: AppPersisted): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    // Keep the in-memory state and all history, including on quota errors.
    return false
  }
}
