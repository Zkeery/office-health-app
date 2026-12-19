import { mealLimit } from '../data/mealSearch'
import type { Restaurant } from '../data/dining'
import type { AppPersisted, MealSlot } from '../types'
import { validRatios } from '../data/mealBudget'
import { DEFAULT_RATIOS, generateDayMeals, mealProfile, planIssues, usualRatios, swapOneMeal, todayISO, validBudget } from '../data/meals'

export function rollDay(state: AppPersisted, date = todayISO()): AppPersisted {
  if (!state.onboarded || state.todayMeals?.date === date) return state
  const cycle = state.cycle
  const scheduled = cycle?.days.find(day => day.date === date)?.menu
  // If the local date goes backwards, restore the recorded day instead of awarding it twice.
  const history = state.mealHistory ?? []
  const recorded = history.findLast(plan => plan.date === date)
  const archived = recorded ? history.filter(plan => plan !== recorded) : history
  return {
    ...state,
    ...(cycle && { cycle: { ...cycle, days: cycle.days.map(day => day.date <= date && day.menu
      ? { date: day.date, exerciseIds: day.exerciseIds, dietFocus: day.dietFocus } : day) } }),
    mealHistory: state.todayMeals ? [...archived, state.todayMeals] : archived,
    todayMeals: recorded ?? scheduled ?? generateDayMeals(state.profile?.dailyBudget ?? 60, usualRatios(state.todayMeals), state.profile?.dietaryNotes ?? '', date),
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
  const profile = mealProfile(state.profile, plan)
  if (!plan?.[slot] || plan.confirmed[slot] || planIssues(plan, profile?.dailyBudget ?? 60, profile?.dietaryNotes ?? '').length) return state
  return { ...state, points: state.points + 10 * (state.isMember ? 2 : 1), todayMeals: { ...plan, confirmed: { ...plan.confirmed, [slot]: true } } }
}

export function swapMealState(state: AppPersisted, slot: MealSlot, date = todayISO(), displayed = state.todayMeals): AppPersisted {
  if (!matchesDisplayedMeal(state, slot, date, displayed)) return rollDay(state, date)
  if (!state.todayMeals) return state
  const profile = mealProfile(state.profile, state.todayMeals)
  const next = swapOneMeal(state.todayMeals, slot, profile?.dailyBudget ?? 60, profile?.dietaryNotes ?? '')
  if (!next) return state
  const restaurants = { ...state.todayMeals.restaurants }
  delete restaurants[slot]
  return { ...state, todayMeals: { ...state.todayMeals, restaurants, [slot]: next } }
}

export function chooseRestaurantState(state: AppPersisted, slot: MealSlot, choice: Restaurant | null, displayed: AppPersisted['todayMeals'], date = todayISO()): AppPersisted {
  const plan = state.todayMeals
  if (!plan || plan !== displayed || !matchesDisplayedMeal(state, slot, date, displayed) || plan.confirmed[slot]) return state
  const profile = mealProfile(state.profile, plan)
  if (choice && (!profile || planIssues(plan, profile.dailyBudget, profile.dietaryNotes).length ||
      (choice.cost !== null && (!Number.isFinite(choice.cost) || choice.cost <= 0 || choice.cost > mealLimit(plan, slot, profile.dailyBudget))))) return state
  const restaurants = { ...plan.restaurants }
  if (choice) {
    // Persist the merchant only, never the user's search center or device position.
    const { id, name, address, cost, rating } = choice
    restaurants[slot] = { id, name, address, cost, rating }
  } else delete restaurants[slot]
  return { ...state, todayMeals: { ...plan, restaurants } }
}
