import { createContext, useContext } from 'react'
import type { AppPersisted, CheckInRecord, MealSlot, OnboardingProfile, WeekDayPlan } from '../types'

export type ToastFn = (msg: string, points?: number) => void

export interface AppContextValue extends AppPersisted {
  toast: string | null
  toastPoints: number | null
  showToast: ToastFn
  clearToast: () => void
  completeOnboarding: (p: OnboardingProfile) => void
  resetOnboarding: () => void
  setMember: (v: boolean) => void
  addPoints: (n: number, reason: string) => void
  regenerateMeals: (budget: number, ratios?: Record<MealSlot, number>) => void
  swapMeal: (slot: MealSlot) => void
  updateProfile: (profile: OnboardingProfile) => void
  confirmMeal: (slot: MealSlot) => void
  completeExercise: (exerciseId: string) => void
  submitCheckIn: (record: Omit<CheckInRecord, 'date'>) => void
  weekPlans: WeekDayPlan[]
  weekCheckInCount: number
  todayCompletedExercises: string[]
  ensureTodayMeals: () => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
