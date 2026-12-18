import type { MealSlot } from '../types'
import { DEFAULT_RATIOS, SLOTS } from './meals'

type Ratios = Record<MealSlot, number>
export const MIN_RATIO = 5
export const MAX_RATIO = 70

export function validRatios(ratios: Ratios) {
  return SLOTS.every(slot => Number.isInteger(ratios[slot]) && ratios[slot] >= MIN_RATIO && ratios[slot] <= MAX_RATIO)
    && SLOTS.reduce((total, slot) => total + ratios[slot], 0) === 100
}

export function adjustRatio(ratios: Ratios, slot: MealSlot, value: number): Ratios {
  const base = validRatios(ratios) ? ratios : DEFAULT_RATIOS
  if (!Number.isFinite(value)) return base
  const selected = Math.max(MIN_RATIO, Math.min(MAX_RATIO, Math.round(value)))
  const [a, b] = SLOTS.filter(other => other !== slot)
  const rest = 100 - selected
  // Bound both untouched sliders while keeping their proportions where possible.
  const preferred = Math.round(rest * base[a] / (base[a] + base[b]))
  const lower = Math.max(MIN_RATIO, rest - MAX_RATIO)
  const upper = Math.min(MAX_RATIO, rest - MIN_RATIO)
  const first = Math.max(lower, Math.min(upper, preferred))
  return { ...base, [slot]: selected, [a]: first, [b]: rest - first }
}

export function splitBudget(budget: number, ratios: Ratios) {
  const cents = Number.isFinite(budget) ? Math.max(0, Math.round(budget * 100)) : 0
  const shares = validRatios(ratios) ? ratios : DEFAULT_RATIOS
  const breakfast = Math.round(cents * shares.breakfast / 100)
  const lunch = Math.min(cents - breakfast, Math.round(cents * shares.lunch / 100))
  return { breakfast: breakfast / 100, lunch: lunch / 100, dinner: (cents - breakfast - lunch) / 100 }
}
