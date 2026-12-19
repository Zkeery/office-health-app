import type { DayMealPlan, MealItem, MealSlot, OnboardingProfile } from '../types'

// Illustrative combinations and estimates, independent of live restaurant results.
const budgetExamples: Omit<MealItem, 'restaurant' | 'tags'>[] = [
  { id: 'p1', name: '馒头 + 无糖豆浆', price: 6, meal: 'breakfast', vegan: true, vegetarian: true, spicy: false },
  { id: 'p2', name: '小米粥 + 水煮蛋', price: 7, meal: 'breakfast', vegan: false, vegetarian: true, spicy: false },
  { id: 'p3', name: '玉米 + 豆浆', price: 8, meal: 'breakfast', vegan: true, vegetarian: true, spicy: false },
  { id: 'p4', name: '土豆丝青菜盖饭', price: 10, meal: 'lunch', vegan: true, vegetarian: true, spicy: false },
  { id: 'p5', name: '番茄炒蛋盖饭', price: 12, meal: 'lunch', vegan: false, vegetarian: true, spicy: false },
  { id: 'p6', name: '香辣豆腐盖饭', price: 12, meal: 'lunch', vegan: true, vegetarian: true, spicy: true },
  { id: 'p7', name: '鸡肉时蔬便当', price: 15, meal: 'lunch', vegan: false, vegetarian: false, spicy: false },
  { id: 'p8', name: '青菜香菇素汤面', price: 10, meal: 'dinner', vegan: true, vegetarian: true, spicy: false },
  { id: 'p9', name: '青菜蛋炒饭', price: 12, meal: 'dinner', vegan: false, vegetarian: true, spicy: false },
  { id: 'p10', name: '香辣肉末拌面', price: 12, meal: 'dinner', vegan: false, vegetarian: false, spicy: true },
  { id: 'p11', name: '豆干时蔬炒饭', price: 14, meal: 'dinner', vegan: true, vegetarian: true, spicy: false },
]

export const MEAL_CATALOG: MealItem[] = [
  ...budgetExamples.map(item => ({ ...item, restaurant: '平价示例', tags: [item.vegan ? '纯素' : '平价'] })),
  { id: 'd1', vegetarian: false, vegan: false, name: '皮蛋瘦肉粥套餐', restaurant: '早一点粥铺', price: 12, meal: 'breakfast', spicy: false, tags: ['清淡', '快'] },
  { id: 'd2', vegetarian: false, vegan: false, name: '全麦三明治 + 豆浆', restaurant: '轻食站 LightBite', price: 18, meal: 'breakfast', spicy: false, tags: ['轻食'] },
  { id: 'd3', vegetarian: true, vegan: true, name: '葱油拌面', restaurant: '阿强面馆', price: 15, meal: 'breakfast', spicy: false, tags: ['面食'] },
  { id: 'd4', vegetarian: false, vegan: false, name: '小笼包（8只）', restaurant: '老上海点心', price: 16, meal: 'breakfast', spicy: false, tags: ['点心'] },
  { id: 'd15', vegetarian: true, vegan: false, name: '燕麦酸奶杯', restaurant: '轻食站 LightBite', price: 14, meal: 'breakfast', spicy: false, tags: ['轻食', '快'] },
  { id: 'd16', vegetarian: true, vegan: false, name: '茶叶蛋 + 豆浆油条', restaurant: '街口早餐摊', price: 10, meal: 'breakfast', spicy: false, tags: ['快', '实惠'] },
  { id: 'd5', vegetarian: false, vegan: false, name: '黄焖鸡米饭', restaurant: '杨记黄焖鸡', price: 26, meal: 'lunch', spicy: true, tags: ['下饭'] },
  { id: 'd6', vegetarian: false, vegan: false, name: '番茄牛腩面', restaurant: '面面聚到', price: 32, meal: 'lunch', spicy: false, tags: ['面食'] },
  { id: 'd7', vegetarian: false, vegan: false, name: '照烧鸡腿便当', restaurant: '日式便当屋', price: 28, meal: 'lunch', spicy: false, tags: ['便当'] },
  { id: 'd8', vegetarian: false, vegan: false, name: '麻辣香锅（小份）', restaurant: '沸腾小锅', price: 36, meal: 'lunch', spicy: true, tags: ['重口'] },
  { id: 'd9', vegetarian: false, vegan: false, name: '低脂鸡胸沙拉', restaurant: '绿叶子沙拉', price: 30, meal: 'lunch', spicy: false, tags: ['轻食'] },
  { id: 'd17', vegetarian: false, vegan: false, name: '咖喱鸡肉盖浇饭', restaurant: '南洋味道', price: 29, meal: 'lunch', spicy: false, tags: ['盖饭'] },
  { id: 'd18', vegetarian: false, vegan: false, name: '鱼香茄子盖饭', restaurant: '家常小炒', price: 22, meal: 'lunch', spicy: true, tags: ['下饭'] },
  { id: 'v1', vegetarian: true, vegan: true, name: '香菇豆腐青菜饭', restaurant: '示例素食厨房', price: 22, meal: 'lunch', spicy: false, tags: ['纯素', '示例配方'] },
  { id: 'd10', vegetarian: false, vegan: false, name: '酸菜鱼（单人）', restaurant: '渝味小馆', price: 38, meal: 'dinner', spicy: true, tags: ['川味'] },
  { id: 'd11', vegetarian: true, vegan: true, name: '蒜蓉西兰花 + 米饭', restaurant: '家常小炒', price: 24, meal: 'dinner', spicy: false, tags: ['清淡'] },
  { id: 'd12', vegetarian: false, vegan: false, name: '牛肉汉堡套餐', restaurant: '街区 Burger', price: 35, meal: 'dinner', spicy: false, tags: ['西式'] },
  { id: 'd13', vegetarian: false, vegan: false, name: '海鲜炒饭', restaurant: '阿姐炒饭', price: 28, meal: 'dinner', spicy: false, tags: ['炒饭'] },
  { id: 'd14', vegetarian: true, vegan: false, name: '番茄鸡蛋面', restaurant: '面面聚到', price: 20, meal: 'dinner', spicy: false, tags: ['面食', '清淡'] },
  { id: 'd19', vegetarian: false, vegan: false, name: '清炖排骨汤 + 青菜', restaurant: '汤鲜记', price: 32, meal: 'dinner', spicy: false, tags: ['清淡'] },
  { id: 'd20', vegetarian: false, vegan: false, name: '宫保鸡丁盖饭', restaurant: '川香小馆', price: 27, meal: 'dinner', spicy: true, tags: ['下饭'] },
]

export const MEAL_LABEL: Record<MealSlot, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
}

export const DEFAULT_RATIOS = { breakfast: 20, lunch: 40, dinner: 40 }

export const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner']
export const DIET_HELP = '支持素食（蛋奶素）、纯素、不吃辣。“吃辣”表示辣或不辣都可以。其他要求如无法核验，会暂停推荐。'

export function parseDiet(note: string) {
  // Match whole positive expressions only. Never remove “吃辣” from a restriction.
  const terms = note.trim().split(/[、，,；;\s+。]+/).filter(Boolean)
  const acceptsSpice = (term: string) => /^(辣|吃辣的?|能吃辣|可以吃辣|可吃辣)$/.test(term)
  const restrictions = terms.filter(term => !acceptsSpice(term))
  const noSpicy = restrictions.some(term => /不能吃辣|不吃辣|忌辣|不要辣|无辣|不辣/.test(term))
  const unsupported = restrictions.some(term =>
    term.replace(/素食友好|蛋奶素|纯素|全素|素食|不能吃辣|不吃辣|忌辣|不要辣|无辣|不辣|无特殊忌口|无忌口|无/g, '').length > 0)
  return {
    vegetarian: /素/.test(note), vegan: /纯素|全素/.test(note), noSpicy,
    acceptsSpicy: !noSpicy && terms.some(acceptsSpice), unsupported,
  }
}

export function validBudget(budget: number) {
  return Number.isFinite(budget) && budget >= 20 && budget <= 300
}

export function fitsDiet(item: MealItem, note: string) {
  const diet = parseDiet(note)
  // Look up current recipe metadata for legacy persisted meals.
  const recipe = MEAL_CATALOG.find(m => m.id === item.id)
  return !!recipe && !diet.unsupported && !(diet.noSpicy && recipe.spicy) &&
    !(diet.vegetarian && !recipe.vegetarian) && !(diet.vegan && !recipe.vegan)
}

// A daily exception is attached to that menu only. Never derive a new default from it.
export function mealProfile(profile: OnboardingProfile | null, menu: DayMealPlan | null) {
  if (!profile || !menu?.todayOnly || !menu.rules) return profile
  return { ...profile, dailyBudget: menu.rules.budget, dietaryNotes: menu.rules.note }
}

export function usualRatios(menu: DayMealPlan | null) {
  return menu?.todayOnly?.usualRatios ?? menu?.rules?.ratios ?? DEFAULT_RATIOS
}

// Regeneration retains confirmed restaurant estimates but clears unconfirmed choices.
function retainedPrice(menu: DayMealPlan | null, slot: MealSlot, item: MealItem) {
  return (menu?.confirmed[slot] && menu.restaurants?.[slot]?.cost) || item.price
}

export function planTotal(plan: DayMealPlan | null) {
  return SLOTS.reduce((sum, slot) => sum + (plan?.[slot] ? Math.round(retainedPrice(plan, slot, plan[slot]) * 100) : 0), 0) / 100
}

// Ratios are preferences; total daily budget and dietary exclusions are hard constraints.
export function generateDayMeals(totalBudget: number, ratios: Record<MealSlot, number>, note: string, date: string, previous?: DayMealPlan | null, replace = false, draw = Math.random): DayMealPlan {
  const fixed = previous?.date === date ? previous : null
  const plan: DayMealPlan = { date, breakfast: null, lunch: null, dinner: null, confirmed: { ...fixed?.confirmed }, rules: { budget: totalBudget, note, ratios: { ...ratios } } }
  for (const slot of SLOTS) if (fixed?.confirmed[slot]) {
    plan[slot] = fixed[slot]
    const saved = fixed.restaurants?.[slot]
    if (saved) plan.restaurants = { ...plan.restaurants, [slot]: saved }
  }
  if (!validBudget(totalBudget) || parseDiet(note).unsupported) return plan
  const pools = SLOTS.map(slot => plan[slot] ? [plan[slot]!] : MEAL_CATALOG.filter(m => m.meal === slot && fitsDiet(m, note)))
  const options: { meals: MealItem[]; score: number }[] = []
  for (const breakfast of pools[0]) for (const lunch of pools[1]) for (const dinner of pools[2]) {
    const meals = [breakfast, lunch, dinner]
    if (replace && fixed && SLOTS.every((slot, i) => fixed[slot]?.id === meals[i].id)) continue
    if (meals.reduce((sum, m) => sum + Math.round(retainedPrice(plan, m.meal, m) * 100), 0) > Math.round(totalBudget * 100)) continue
    const score = meals.reduce((sum, m, i) => sum + Math.abs(m.price - totalBudget * ratios[SLOTS[i]] / 100), 0)
    options.push({ meals, score })
  }
  options.sort((a, b) => a.score - b.score)
  const selected = options[Math.floor(draw() * Math.min(4, options.length))]
  if (!selected && replace && fixed && !planIssues(fixed, totalBudget, note).length) return fixed
  if (selected) SLOTS.forEach((slot, i) => { plan[slot] = selected.meals[i] })
  return plan
}

// Confirmed meals keep their recorded price; unconfirmed slots use current catalog prices.
export function minimumMealBudget(note: string, previous?: DayMealPlan | null, date = todayISO()): number | null {
  if (parseDiet(note).unsupported) return null
  const fixed = previous?.date === date ? previous : null
  let cents = 0
  for (const slot of SLOTS) {
    const item = fixed?.confirmed[slot] ? fixed[slot] : null
    if (item && !fitsDiet(item, note)) return null
    const price = item ? retainedPrice(fixed, slot, item) :
      Math.min(...MEAL_CATALOG.filter(m => m.meal === slot && fitsDiet(m, note)).map(m => m.price))
    if (!Number.isFinite(price)) return null
    cents += Math.round(price * 100)
  }
  return cents / 100
}

export function budgetShortfall(minimum: number, budget: number) {
  return Math.max(0, Math.round(minimum * 100) - Math.round(budget * 100)) / 100
}

export function planIssues(plan: DayMealPlan | null, budget: number, note: string): string[] {
  const issues: string[] = []
  if (!validBudget(budget)) issues.push('每日预算请输入 20–300 元。')
  if (parseDiet(note).unsupported) issues.push('饮食备注中有暂不支持核验的要求，已暂停推荐。请在出餐页核对饮食要求。')
  if (!plan) return issues
  if (planTotal(plan) > budget) issues.push(`当前餐单预计 ¥${planTotal(plan)}，超过预算 ¥${budget}。已确认用餐保留为记录，请调整预算后重新生成未确认餐次。`)
  const conflicts = SLOTS.filter(slot => plan[slot] && !fitsDiet(plan[slot]!, note))
  if (conflicts.length && !parseDiet(note).unsupported) issues.push(`${conflicts.map(slot => MEAL_LABEL[slot]).join('、')}与当前饮食要求不符。已确认餐次保留原记录，未确认餐次请重新生成。`)
  if (SLOTS.some(slot => !plan[slot]) && !parseDiet(note).unsupported && validBudget(budget)) {
    const minimum = minimumMealBudget(note, plan, plan.date)
    if (minimum === null) issues.push('示例菜单缺少符合要求的餐次，无法组成三餐。可自行安排，或确认后调整档案。')
    else {
      issues.push(budget < minimum
        ? `当前预算不足以匹配示例三餐，最低需要 ¥${minimum}/天，还差 ¥${budgetShortfall(minimum, budget)}。`
        : '当前餐单尚未完整，请重新出餐。')
    }
  }
  return issues
}

export function swapOneMeal(plan: DayMealPlan, slot: MealSlot, budget: number, note: string): MealItem | null {
  if (plan.confirmed[slot] || !validBudget(budget)) return null
  const remaining = budget - SLOTS.filter(s => s !== slot).reduce((sum, s) => sum + (plan.restaurants?.[s]?.cost ?? plan[s]?.price ?? 0), 0)
  const pool = MEAL_CATALOG.filter(m => m.meal === slot && m.id !== plan[slot]?.id && m.price <= remaining && fitsDiet(m, note))
  return pool[Math.floor(Math.random() * pool.length)] ?? null
}

export function todayISO() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDaysISO(base: string, delta: number) {
  const d = new Date(base + 'T12:00:00')
  d.setDate(d.getDate() + delta)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
