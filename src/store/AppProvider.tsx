import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppPersisted, DayMealPlan, CheckInRecord, MealSlot, OnboardingProfile } from '../types'
import { EXERCISES } from '../data/exercises'
import { addDaysISO, todayISO } from '../data/meals'
import { recordCheckIn } from './checkIn'
import { startCycle, swapExerciseState, syncDay, updateSchedule, visibleWeek } from './planCycle'
import { chooseRestaurantState, matchesDisplayedMeal, confirmMealState, swapMealState } from './mealState'
import { AppContext, type AppContextValue, type ToastFn } from './AppContext'
import { DEFAULT_STATE, STORAGE_KEY, readState, reconcileState, saveState } from './storage'

export function AppProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(readState)
  const [state, setState] = useState<AppPersisted>(() => syncDay(initial ?? DEFAULT_STATE))
  const lastSaved = useRef(initial)
  const [storageError, setStorageError] = useState<'read' | 'write' | 'conflict' | null>(initial ? null : 'read')
  const date = state.todayMeals?.date ?? todayISO()
  const [toast, setToast] = useState<string | null>(null)
  const [toastPoints, setToastPoints] = useState<number | null>(null)

  useEffect(() => {
    if (storageError || !lastSaved.current) return
    const saved = readState()
    if (!saved) {
      queueMicrotask(() => setStorageError('read'))
      return
    }
    const next = reconcileState(lastSaved.current, state, saved)
    if (!next) {
      queueMicrotask(() => setStorageError('conflict'))
      return
    }
    if (next !== saved && !saveState(next)) {
      queueMicrotask(() => setStorageError('write'))
      return
    }
    lastSaved.current = next
    if (next !== state) queueMicrotask(() => setState(current => current === state ? next : current))
  }, [state, storageError])

  useEffect(() => {
    const refresh = () => setState(s => syncDay(s))
    const sync = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue || storageError) return
      const saved = readState()
      if (!saved) { setStorageError('read'); return }
      const previous = lastSaved.current
      setState(current => current === previous ? syncDay(saved) : current)
    }
    const timer = window.setInterval(refresh, 1000)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', sync)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('storage', sync) }
  }, [storageError])

  const showToast: ToastFn = useCallback((msg, points) => {
    setToast(msg)
    setToastPoints(points ?? null)
    window.setTimeout(() => {
      setToast(null)
      setToastPoints(null)
    }, 2200)
  }, [])

  const clearToast = useCallback(() => {
    setToast(null)
    setToastPoints(null)
  }, [])

  const completeOnboarding = useCallback((p: OnboardingProfile) => {
    setState((s) => syncDay({ ...s, onboarded: true, profile: p }))
  }, [])

  const resetOnboarding = useCallback(() => {
    setState({ ...DEFAULT_STATE })
  }, [])

  const setMember = useCallback((v: boolean) => {
    setState((s) => ({ ...s, isMember: v }))
  }, [])

  const award = useCallback(
    (n: number, reason: string) => {
      setState((s) => {
        const mult = s.isMember ? 2 : 1
        const gained = n * mult
        queueMicrotask(() => showToast(reason, gained))
        return { ...s, points: s.points + gained }
      })
    },
    [showToast],
  )

  const updateProfile = useCallback((profile: OnboardingProfile) => {
    setState(s => updateSchedule(s, profile, todayISO()))
    showToast('已更新档案和剩余安排，完成记录已保留')
  }, [showToast])

  // Save the exact combination validated by the form, without another random draw.
  const saveMealPlan = (plan: DayMealPlan) => {
    setState(s => {
      if (!s.profile || !plan.rules || plan.date !== todayISO() || s.todayMeals !== state.todayMeals) return s
      return updateSchedule(s, { ...s.profile, dailyBudget: plan.rules.budget }, plan.date, plan)
    })
  }

  const displayed = state.todayMeals
  const swapMeal = useCallback((slot: MealSlot) => {
    setState(s => {
      const date = todayISO()
      const next = swapMealState(s, slot, date, displayed)
      if (!matchesDisplayedMeal(s, slot, date, displayed)) {
        queueMicrotask(() => showToast('餐单已更新，请核对后再换餐'))
      } else {
        queueMicrotask(() => showToast(next.todayMeals === s.todayMeals ? '当前约束下没有其他可选菜品；可调整档案' : '已更换未确认餐次'))
      }
      return next
    })
  }, [displayed, showToast])

  const ensureTodayMeals = useCallback(() => { setState(s => syncDay(s)) }, [])

  const confirmMeal = useCallback((slot: MealSlot) => {
    setState(s => {
      const date = todayISO()
      const next = confirmMealState(s, slot, date, displayed)
      if (!matchesDisplayedMeal(s, slot, date, displayed)) {
        queueMicrotask(() => showToast('餐单已更新，请核对后再确认'))
      }
      if (next.points > s.points) queueMicrotask(() => showToast('已记录用餐（未记录实际支付）', next.points - s.points))
      return next
    })
  }, [displayed, showToast])

  const completeExercise = useCallback(
    (exerciseId: string) => {
      if (!EXERCISES.some(ex => ex.id === exerciseId)) return
      const today = todayISO()
      setState((s) => {
        const list = s.completedExercises[today] ?? []
        if (list.includes(exerciseId)) return s
        const mult = s.isMember ? 2 : 1
        const gained = 15 * mult
        queueMicrotask(() => showToast('完成运动', gained))
        return {
          ...s,
          points: s.points + gained,
          completedExercises: {
            ...s.completedExercises,
            [today]: [...list, exerciseId],
          },
        }
      })
    },
    [showToast],
  )

  const submitCheckIn = useCallback(
    (record: CheckInRecord) => {
      const today = todayISO()
      if (record.date !== today) {
        setState(s => syncDay(s, today))
        showToast('日期已变化，请重新填写今日打卡')
        return
      }
      setState(s => {
        const next = recordCheckIn(s, record, today)
        if (next === s) queueMicrotask(() => showToast('今日已打卡'))
        else queueMicrotask(() => showToast('打卡成功', next.points - s.points))
        return next
      })
    },
    [showToast],
  )

  const weekPlans = useMemo(() => visibleWeek(state.cycle?.days ?? [], date), [state.cycle, date])

  const weekCheckInCount = useMemo(() => {
    const start = weekPlans.some(d => d.isToday) ? weekPlans[0].date : addDaysISO(date, -6)
    return state.checkIns.filter((c) => c.date >= start && c.date <= date).length
  }, [state.checkIns, date, weekPlans])

  const todayCompletedExercises = state.completedExercises[todayISO()] ?? []

  const value: AppContextValue = {
    ...state,
    toast,
    toastPoints,
    showToast,
    clearToast,
    completeOnboarding,
    resetOnboarding,
    setMember,
    addPoints: award,
    saveMealPlan,
    chooseRestaurant: (slot, restaurant) => setState(s => chooseRestaurantState(s, slot, restaurant, displayed)),
    swapMeal,
    updateProfile,
    startNextCycle: () => setState(s => date === todayISO() ? startCycle(s, date) : syncDay(s)),
    replanRemaining: () => setState(s => date === todayISO() && s.profile && s.cycle === state.cycle &&
      s.cycle?.days.some(day => day.date === date) ? updateSchedule(s, s.profile, date, undefined, true) : syncDay(s)),
    swapExercise: (id, replacement) => setState(s => date === todayISO() && s.cycle === state.cycle
      ? swapExerciseState(s, date, id, replacement) : syncDay(s)),
    confirmMeal,
    completeExercise,
    submitCheckIn,
    weekPlans,
    weekCheckInCount,
    todayCompletedExercises,
    ensureTodayMeals,
  }

  return <AppContext.Provider value={value}>
    {storageError && <div className="storage-warning" role="alert">
      {storageError === 'read' && '本地记录读取失败，已暂停保存以保护原记录。当前改动仅在本页有效。'}
      {storageError === 'conflict' && '其他页面也修改了这些记录，已暂停保存。请先核对并记下本页改动，再刷新载入已保存版本。'}
      {storageError === 'write' && '本地保存失败，最新改动可能在刷新后丢失。请检查浏览器存储权限和剩余空间。'}
      {storageError === 'write' && <button type="button" onClick={() => setStorageError(null)}>重试保存</button>}
    </div>}
    {children}
  </AppContext.Provider>
}
