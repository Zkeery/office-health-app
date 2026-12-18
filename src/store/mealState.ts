import type { AppPersisted, MealSlot } from '../types'
import { validRatios } from '../data/mealBudget'
import { DEFAULT_RATIOS, generateDayMeals, planIssues, swapOneMeal, todayISO, validBudget } from '../data/meals'

export function rollDay(state: AppPersisted, date = todayISO()): AppPersisted {
  if (!state.onboarded || state.todayMeals?.date === date) return state
  return {
    ...state,
    mealHistory: state.todayMeals ? [...(state.mealHistory ?? []), state.todayMeals] : state.mealHistory ?? [],
    todayMeals: generateDayMeals(state.profile?.dailyBudget ?? 60, DEFAULT_RATIOS, state.profile?.dietaryNotes ?? '', date),
  }
}

export function regenerate(state: AppPersisted, budget: number, ratios = DEFAULT_RATIOS, date = todayISO()): AppPersisted {
  if (!validBudget(budget)) return state
  const current = rollDay(state, date)
  const shares = validRatios(ratios) ? ratios : DEFAULT_RATIOS
  return {
    ...current,
    profile: current.profile ? { ...current.profile, dailyBudget: budget } : null,
    todayMeals: generateDayMeals(budget, shares, current.profile?.dietaryNotes ?? '', date, current.todayMeals),
  }
}

// Bind an action to the meal the user actually saw, even if the day has rolled over.
export function matchesDisplayedMeal(state: AppPersisted, slot: MealSlot, date: string, displayed: AppPersisted['todayMeals']) {
  const current = state.todayMeals
  return displayed?.date === date && current?.date === date &&
    !!displayed[slot] && displayed[slot].id === current[slot]?.id
}

export function confirmMealState(state: AppPersisted, slot: MealSlot, date = todayISO(), displayed = state.todayMeals): AppPersisted {
  if (!matchesDisplayedMeal(state, slot, date, displayed)) return rollDay(state, date)
  const plan = state.todayMeals
  if (!plan?.[slot] || plan.confirmed[slot] || planIssues(plan, state.profile?.dailyBudget ?? 60, state.profile?.dietaryNotes ?? '').length) return state
  return { ...state, points: state.points + 10 * (state.isMember ? 2 : 1), todayMeals: { ...plan, confirmed: { ...plan.confirmed, [slot]: true } } }
}

export function swapMealState(state: AppPersisted, slot: MealSlot, date = todayISO(), displayed = state.todayMeals): AppPersisted {
  if (!matchesDisplayedMeal(state, slot, date, displayed)) return rollDay(state, date)
  if (!state.todayMeals) return state
  const next = swapOneMeal(state.todayMeals, slot, state.profile?.dailyBudget ?? 60, state.profile?.dietaryNotes ?? '')
  if (!next) return state
  return { ...state, todayMeals: { ...state.todayMeals, [slot]: next } }
}
