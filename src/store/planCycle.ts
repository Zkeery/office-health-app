import { EXERCISES } from '../data/exercises'
import { validRatios } from '../data/mealBudget'
import { addDaysISO, DEFAULT_RATIOS, generateDayMeals, minimumMealBudget, planIssues, SLOTS, todayISO, usualRatios, validBudget } from '../data/meals'
import { weekPlansFrom } from '../data/weekPlans'
import type { AppPersisted, DayMealPlan, OnboardingProfile, PlanDay, WeekDayPlan } from '../types'
import { rollDay } from './mealState'

const reminders = {
  '偶尔': ['提前看看家里有哪些食材', '明天的午餐可以提前备好'],
  '每周3-4次': ['点餐前对照一下今日预算', '外卖和自备餐都可以按餐单选'],
  '几乎每天': ['下单前记得算上配送费', '点外卖时核对一下配料和备注'],
}
const groups = {
  '均衡': [],
  '拉伸放松': ['拉伸', '恢复'],
  '轻活动': ['恢复'],
  '力量': ['力量', '核心'],
}

function rotate(ids: string[], n: number) {
  if (!ids.length) return []
  return [...ids.slice(n % ids.length), ...ids.slice(0, n % ids.length)]
}

function motions(profile: OnboardingProfile, index: number, date: string, completed: string[], previous?: string[]) {
  const preference = groups[profile.exercisePreference ?? '均衡']
  const light = profile.exercisePreference === '轻活动'
  const preferred = EXERCISES.filter(ex => preference?.some(c => c === ex.category) ||
    (light && ex.id === 'e10')).map(ex => ex.id)
  const offset = { '6-8': 0, '8-10': 1, '10+': 2 }[profile.sitHours] ?? 0
  const seed = Date.parse(date + 'T00:00:00Z') / 86400000
  const all = EXERCISES.map(ex => ex.id)
  const general = rotate(all, seed + offset)
  const breaks = EXERCISES.filter(ex => ['拉伸', '恢复'].includes(ex.category)).map(ex => ex.id)
  const first = rotate(preferred, seed + offset)
  const second = light || offset === 2 || (offset === 1 && index % 2 === 0) ? rotate(breaks, seed) : rotate(general, 3)
  const locked = previous?.filter(id => completed.includes(id)) ?? []
  const chosen = new Set(locked)
  return [0, 1].map(slot => {
    const old = previous?.[slot]
    if (old && locked.includes(old)) return old
    const available = (ids: string[]) => ids.filter(id => !chosen.has(id) && !completed.includes(id))
    const options = available(slot ? second : first)
    const alternatives = available(general)
    const different = (id: string) => !previous?.includes(id)
    const id = options.find(different) ?? (light ? options[0] : undefined) ??
      alternatives.find(different) ?? alternatives[0] ?? old ?? general.find(id => !chosen.has(id))!
    chosen.add(id)
    return id
  })
}

function schedule(state: AppPersisted, start: string, date: string, changes: { food: boolean; motion: boolean; replan?: boolean }, previous?: PlanDay[]) {
  const profile = state.profile!
  const tips = reminders[profile.takeoutFreq] ?? reminders['偶尔']
  const ratios = usualRatios(state.todayMeals)
  return weekPlansFrom(start).map(({ date: day, dietFocus, exerciseIds: legacyIds }, i): PlanDay => {
    const old = previous?.[i]
    if (old && day < date) return old
    // Migration keeps finished items from the old calendar-based daily plan in their slots.
    const done = state.completedExercises[day] ?? []
    const legacy = !state.cycle && day === date && legacyIds.some(id => done.includes(id)) ? legacyIds : undefined
    const plan: PlanDay = {
      date: day, dietFocus: dietFocus + ' · ' + tips[i % tips.length],
      exerciseIds: old && !changes.motion ? old.exerciseIds :
        motions(profile, i, day, done, old?.exerciseIds ?? legacy),
    }
    if (day > date) plan.menu = old && !changes.food ? old.menu :
      generateDayMeals(profile.dailyBudget, ratios, profile.dietaryNotes, day, old?.menu, changes.replan)
    return plan
  })
}

export function startCycle(state: AppPersisted, date = todayISO()): AppPersisted {
  if (!state.onboarded || !state.profile || (state.cycle && date <= state.cycle.days[6].date)) return state
  const current = rollDay(state, date)
  const days = schedule(current, date, date, { food: true, motion: true })
  return { ...current, cycle: { start: date, days, ...(state.cycle && { previousStart: state.cycle.start }) } }
}

export function syncDay(state: AppPersisted, date = todayISO()) {
  const current = rollDay(state, date)
  return current.cycle ? current : startCycle(current, date)
}

// On load, retry previously unfillable days once. Never reroll an existing choice.
export function restoreSchedule(state: AppPersisted, date = todayISO()): AppPersisted {
  const current = syncDay(state, date)
  const { profile, cycle } = current
  if (!current.onboarded || !profile || !cycle) return current
  const { dailyBudget, dietaryNotes } = profile
  function recover(menu: DayMealPlan) {
    if (SLOTS.every(slot => menu[slot]) ||
        SLOTS.some(slot => !menu.confirmed[slot] && (menu[slot] || menu.restaurants?.[slot]))) return menu
    const rules = menu.rules
    if (rules && (rules.budget !== dailyBudget || rules.note !== dietaryNotes || !validRatios(rules.ratios))) return menu
    // All tabs migrating the same day should agree on the choice, even before a storage event.
    const dayIndex = Date.parse(menu.date) / 86400000
    const next = generateDayMeals(dailyBudget, rules?.ratios ?? DEFAULT_RATIOS, dietaryNotes,
      menu.date, menu, false, () => (dayIndex % 4) / 4)
    return planIssues(next, dailyBudget, dietaryNotes).length ? menu : next
  }
  const todayMeals = current.todayMeals && recover(current.todayMeals)
  const days = cycle.days.map(day => {
    if (day.date <= date || !day.menu) return day
    const menu = recover(day.menu)
    return menu === day.menu ? day : { ...day, menu }
  })
  const sameDays = days.every((day, i) => day === cycle.days[i])
  if (todayMeals === current.todayMeals && sameDays) return current
  return { ...current, todayMeals, cycle: sameDays ? cycle : { ...cycle, days } }
}

export function updateSchedule(state: AppPersisted, profile: OnboardingProfile, date: string, savedMenu?: DayMealPlan, replan = false): AppPersisted {
  const current = syncDay(state, date)
  const { cycle, todayMeals, profile: old } = current
  if (!old || (savedMenu && savedMenu.date !== date)) return current
  const food = replan || profile.dailyBudget !== old.dailyBudget || profile.dietaryNotes !== old.dietaryNotes ||
    (!!savedMenu && JSON.stringify(savedMenu.rules?.ratios) !== JSON.stringify(usualRatios(todayMeals)))
  const motion = replan || old.sitHours !== profile.sitHours || (profile.exercisePreference ?? '均衡') !== (old.exercisePreference ?? '均衡')
  const keepException = replan && todayMeals?.todayOnly && todayMeals.rules
  const next = { ...current, profile, todayMeals: savedMenu ?? (food && !keepException
    ? generateDayMeals(profile.dailyBudget, usualRatios(todayMeals), profile.dietaryNotes, date, todayMeals, replan)
    : todayMeals) }
  if (!cycle || date > cycle.days[6].date || !(food || motion || profile.takeoutFreq !== old.takeoutFreq)) return next
  return { ...next, cycle: { ...cycle, days: schedule(next, cycle.start, date, { food, motion, replan }, cycle.days) } }
}

// Commit the reviewed menu and its constraints together, without a second random draw.
export function saveMenuDraft(state: AppPersisted, menu: DayMealPlan, displayed: DayMealPlan | null, date: string): AppPersisted {
  const rules = menu.rules
  if (!state.profile || !rules || menu.date !== date || state.todayMeals !== displayed ||
      !validRatios(rules.ratios) || planIssues(menu, rules.budget, rules.note).length) return state
  if (menu.todayOnly) {
    const { requested } = menu.todayOnly
    const alreadyAccepted = displayed?.todayOnly?.requested === requested &&
      displayed.rules?.budget === rules.budget && displayed.rules.note === rules.note
    if (!validBudget(requested) || rules.budget <= requested ||
        (!alreadyAccepted && rules.budget !== minimumMealBudget(rules.note, displayed, date))) return state
    return { ...state, todayMeals: { ...menu, todayOnly: { requested, usualRatios: usualRatios(displayed) } } }
  }
  return updateSchedule(state, { ...state.profile, dailyBudget: rules.budget, dietaryNotes: rules.note }, date, menu)
}

export function swapExerciseState(state: AppPersisted, date: string, id: string, replacement: string): AppPersisted {
  const day = state.cycle?.days.find(d => d.date === date)
  const done = state.completedExercises[date] ?? []
  if (!state.cycle || state.todayMeals?.date !== date || !day?.exerciseIds.includes(id) ||
      day.exerciseIds.includes(replacement) || done.includes(id) || done.includes(replacement) ||
      !EXERCISES.some(ex => ex.id === replacement)) return state
  const exerciseIds = day.exerciseIds.map(value => value === id ? replacement : value)
  return { ...state, cycle: { ...state.cycle, days: state.cycle.days.map(d => d === day ? { ...day, exerciseIds } : d) } }
}

export function visibleWeek(days: PlanDay[], date: string): WeekDayPlan[] {
  return days.map(({ date: day, exerciseIds, dietFocus }) => ({
    date: day, exerciseIds, dietFocus, isToday: day === date,
    dayLabel: day === date ? '今天' : '周' + '日一二三四五六'[new Date(day + 'T12:00:00').getDay()],
  }))
}

export function review(state: AppPersisted, start: string) {
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i))
  const checkIns = state.checkIns.filter(c => dates.includes(c.date))
  const meals = dates.reduce((n, day) => {
    const menu = state.todayMeals?.date === day ? state.todayMeals : state.mealHistory.find(m => m.date === day)
    return n + Object.values(menu?.confirmed ?? {}).filter(Boolean).length
  }, 0)
  return {
    meals, exercises: dates.reduce((n, day) => n + (state.completedExercises[day]?.length ?? 0), 0),
    count: checkIns.length,
    energy: checkIns.length ? (checkIns.reduce((n, c) => n + c.energy, 0) / checkIns.length).toFixed(1) : null,
  }
}
