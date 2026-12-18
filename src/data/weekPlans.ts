import type { WeekDayPlan } from '../types'
import { EXERCISES } from './exercises'
import { addDaysISO } from './meals'

const DIET_FOCUS = [
  '清淡易消化',
  '优质蛋白',
  '控油少炸',
  '蔬果补充',
  '碳水均衡',
  '轻食日',
  '暖胃汤品',
]

export function weekPlansFrom(today: string): WeekDayPlan[] {
  const labels = ['日', '一', '二', '三', '四', '五', '六']
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDaysISO(today, i)
    // Count calendar days, independent of local daylight-saving changes.
    const day = new Date(date + 'T00:00:00Z')
    const index = day.getTime() / 86400000
    const exercise = (offset: number) => EXERCISES[(index + offset) % EXERCISES.length].id
    return {
      date,
      dayLabel: i === 0 ? '今天' : `周${labels[day.getUTCDay()]}`,
      dietFocus: DIET_FOCUS[index % DIET_FOCUS.length],
      exerciseIds: [exercise(0), exercise(3)],
      isToday: i === 0,
    }
  })
}
