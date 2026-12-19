import type { DayMealPlan, MealSlot } from '../types'
import { SLOTS, MEAL_LABEL } from './meals'

// Search terms describe a cuisine or dish, never the simulated restaurant or profile text.
const keywords: Record<string, string> = {
  d1: '粥', d2: '三明治', d3: '拌面', d4: '小笼包', d15: '酸奶', d16: '豆浆',
  d5: '黄焖鸡', d6: '牛肉面', d7: '便当', d8: '麻辣香锅', d9: '轻食', d17: '咖喱',
  d18: '盖饭', v1: '素食', d10: '酸菜鱼', d11: '素食', d12: '汉堡', d13: '炒饭',
  d14: '面馆', d19: '汤', d20: '川菜',
}

export function mealMapLink(plan: DayMealPlan, slot: MealSlot) {
  const meal = plan[slot]
  if (!meal || !Object.hasOwn(keywords, meal.id)) return null
  return '/map?' + new URLSearchParams({ meal: slot, dish: meal.id, day: plan.date })
}

export function resolveMealSearch(query: string, plan: DayMealPlan | null, today: string) {
  const params = new URLSearchParams(query)
  const slot = SLOTS.find(key => key === params.get('meal'))
  if (!slot || !plan || plan.confirmed[slot] || today !== plan.date || params.get('day') !== today) return null
  const meal = plan[slot]
  if (!meal || meal.id !== params.get('dish') || !Object.hasOwn(keywords, meal.id)) return null
  return { slot, label: MEAL_LABEL[slot], meal, term: keywords[meal.id], day: today }
}
