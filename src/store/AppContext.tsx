import type { Restaurant } from '../data/dining'
import { createContext, useContext } from 'react'
import type { AppPersisted, DayMealPlan, CheckInRecord, MealSlot, OnboardingProfile, WeekDayPlan } from '../types'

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
  saveMealPlan: (plan: DayMealPlan) => void
  chooseRestaurant: (slot: MealSlot, restaurant: Restaurant | null) => void
  swapMeal: (slot: MealSlot) => void
  startNextCycle: () => void
  replanRemaining: () => void
  swapExercise: (id: string, replacement: string) => void
  updateProfile: (profile: OnboardingProfile) => void
  confirmMeal: (slot: MealSlot) => void
  completeExercise: (exerciseId: string) => void
  submitCheckIn: (record: CheckInRecord) => void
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
