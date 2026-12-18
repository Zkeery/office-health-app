import type { AppPersisted } from '../types'

export const STORAGE_KEY = 'gongwei-xingdong-v1'

export const DEFAULT_STATE: AppPersisted = {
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
    return { ...DEFAULT_STATE, ...saved }
  } catch {
    return null
  }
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
