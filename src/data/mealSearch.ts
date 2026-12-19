import type { DayMealPlan, MealSlot } from '../types'
import { splitBudget } from './mealBudget'
import { DEFAULT_RATIOS, parseDiet, SLOTS, MEAL_LABEL } from './meals'
import { keywords } from './dining'

export function mealMapLink(plan: DayMealPlan, slot: MealSlot) {
  const meal = plan[slot]
  if (!meal || !Object.hasOwn(keywords, meal.id)) return null
  return '/map?' + new URLSearchParams({ meal: slot, dish: meal.id, day: plan.date })
}

export function resolveMealSearch(query: string, plan: DayMealPlan | null, today: string, note = plan?.rules?.note ?? '') {
  const params = new URLSearchParams(query)
  const slot = SLOTS.find(key => key === params.get('meal'))
  if (!slot || !plan || plan.confirmed[slot] || today !== plan.date || params.get('day') !== today) return null
  const meal = plan[slot]
  if (!meal || meal.id !== params.get('dish') || !Object.hasOwn(keywords, meal.id)) return null
  const diet = parseDiet(note)
  if (diet.unsupported) return null
  return { slot, label: MEAL_LABEL[slot], meal, term: diet.vegetarian ? '素食' : keywords[meal.id], day: today }
}

export function mealEstimate(plan: DayMealPlan, slot: MealSlot) {
  return plan.restaurants?.[slot]?.cost ?? plan[slot]?.price ?? 0
}

export function mealLimit(plan: DayMealPlan, slot: MealSlot, daily: number) {
  const share = splitBudget(daily, plan.rules?.ratios ?? DEFAULT_RATIOS)[slot]
  const reserved = SLOTS.filter(s => s !== slot).reduce((total, s) => total + mealEstimate(plan, s), 0)
  return Math.max(0, Math.min(share, Math.round((daily - reserved) * 100) / 100))
}
