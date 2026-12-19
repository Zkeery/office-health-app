import assert from 'node:assert/strict'
import { test } from 'node:test'
import ts from 'typescript'
import { existsSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { registerHooks } from 'node:module'
// Run production domain code without adding a test framework or changing Vite imports.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) {
      specifier += existsSync(new URL(specifier + '.tsx', context.parentURL)) ? '.tsx' : '.ts'
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (/\.tsx?$/.test(url)) {
      const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        fileName: url,
        compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      }).outputText
      return { format: 'module', shortCircuit: true, source }
    }
    return next(url, context)
  },
})
const { generateDayMeals, DEFAULT_RATIOS, SLOTS, planTotal, parseDiet, mealProfile, planIssues, MEAL_CATALOG, fitsDiet, minimumMealBudget } = await import('../src/data/meals.ts')
const { regenerate, rollDay, confirmMealState, swapMealState } = await import('../src/store/mealState.ts')
const { EXERCISES } = await import('../src/data/exercises.ts')
const date = '2026-09-09'
const state = (budget = 80, note = '') => ({ onboarded: true, profile: { ageBand: '29-35', sitHours: '8-10', takeoutFreq: '偶尔', dailyBudget: budget, dietaryNotes: note, completedAt: date }, points: 75, isMember: false, checkIns: [{ date: '2026-09-08', ate: true, moved: true, energy: 4 }], todayMeals: null, mealHistory: [], completedExercises: { [date]: ['e1'] }, weeklyCheckInTarget: 7 })

test('20元素食不伪造三餐，报告菜单最低价格', () => {
  const plan = generateDayMeals(20, DEFAULT_RATIOS, '素食', date)
  assert.equal(planTotal(plan), 0)
  assert(SLOTS.every(slot => plan[slot] === null))
  assert(planIssues(plan, 20, '素食').some(issue => issue.includes('¥26')))
})
test('随机生成与换餐始终满足硬约束，极端比例只作偏好', () => {
  for (const note of ['', '素食', '纯素', '素食、不吃辣']) for (const budget of [20, 52, 60, 80, 300]) for (let i = 0; i < 30; i++) {
    const ratios = i % 2 ? DEFAULT_RATIOS : { breakfast: 70, lunch: 25, dinner: 5 }
    let current = regenerate(state(budget, note), budget, ratios, date)
    if (!SLOTS.every(slot => current.todayMeals[slot])) continue
    assert(planTotal(current.todayMeals) <= budget)
    for (const slot of SLOTS) {
      assert(fitsDiet(current.todayMeals[slot], note))
      const before = current.todayMeals[slot].id
      const swapped = swapMealState(current, slot, date)
      if (swapped !== current) assert.notEqual(swapped.todayMeals[slot].id, before)
      current = swapped
      assert(planTotal(current.todayMeals) <= budget)
      assert(fitsDiet(current.todayMeals[slot], note))
    }
  }
})

const { AppContext } = await import('../src/store/AppContext.tsx')
const { mealMapLink, mealLimit, resolveMealSearch } = await import('../src/data/mealSearch.ts')
const { MealCard } = await import('../src/components/MealCard.tsx')

test('整日换餐无替代时返回原计划，有替代时保证更换且保留确认记录', () => {
  const sole = generateDayMeals(26, DEFAULT_RATIOS, '纯素、不吃辣', date)
  assert.equal(generateDayMeals(26, DEFAULT_RATIOS, '纯素、不吃辣', date, sole, true), sole)
  const original = generateDayMeals(80, DEFAULT_RATIOS, '', date)
  original.confirmed.lunch = true
  for (let i = 0; i < 40; i++) {
    const next = generateDayMeals(80, DEFAULT_RATIOS, '', date, original, true)
    assert(SLOTS.some(slot => next[slot].id !== original[slot].id))
    assert.equal(next.lunch, original.lunch)
    assert.deepEqual(next.confirmed, { lunch: true })
    assert.deepEqual(planIssues(next, 80, ''), [])
  }
  const impossible = generateDayMeals(20, DEFAULT_RATIOS, '', date, original, true)
  assert(planIssues(impossible, 20, '').length)
})

test('全目录可从餐次关联菜品关键词，备注和预算不写入网址，过期链接不沿用', () => {
  for (const item of MEAL_CATALOG) {
    const plan = { date, [item.meal]: item, confirmed: {}, rules: { note: '不吃辣', budget: 89 } }
    const url = new URL(mealMapLink(plan, item.meal), 'http://localhost')
    assert.deepEqual([...url.searchParams.keys()], ['meal', 'dish', 'day'])
    const linked = resolveMealSearch(url.search, plan, date)
    assert.equal(linked.meal.id, item.id)
    assert.equal(resolveMealSearch(url.search, plan, date, '私人备注'), null)
    assert(linked.term && linked.term !== item.restaurant)
    assert.equal(resolveMealSearch(url.search, plan, '2026-09-10'), null)
    assert.equal(resolveMealSearch(url.search, { ...plan, [item.meal]: null }, date), null)
    assert.equal(resolveMealSearch(url.search, { ...plan, confirmed: { [item.meal]: true } }, date), null)
  }
})

const { chooseRestaurantState } = await import('../src/store/mealState.ts')
const shop = { id: 'shop', name: '测试素食店', address: '示例路', cost: 14, rating: 4.2 }

test('餐厅关联对应日期及菜品，刷新后保留，不自动确认或写入定位', () => {
  const initial = rollDay(state(80, '纯素'), date)
  const plan = initial.todayMeals
  const next = chooseRestaurantState(initial, 'lunch', { ...shop, point: [121, 31] }, plan, date)
  assert.deepEqual(next.todayMeals.restaurants, { lunch: shop })
  assert.equal(next.points, initial.points)
  assert.deepEqual(next.todayMeals.confirmed, {})
  const render = value => renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(AppContext.Provider, { value }, createElement(MealCard, {
      meal: value.todayMeals.lunch, slot: 'lunch', onConfirm: () => assert.fail('不自动确认'),
    }))))
  const html = render(JSON.parse(JSON.stringify(next)))
  assert.match(render(initial), /找附近餐厅/)
  assert.match(html, /重新选店/)
  assert.doesNotMatch(html, /模拟餐厅/)
  assert.match(html, /备选餐厅 · 测试素食店/)
  assert.match(html, /我已用餐/)
  assert.doesNotMatch(render(rollDay(next, '2026-09-10')), /测试素食店/)
  assert.equal(chooseRestaurantState(next, 'lunch', shop, plan, date), next)
  assert.equal(chooseRestaurantState(initial, 'lunch', shop, plan, '2026-09-10'), initial)
  assert.equal(chooseRestaurantState(initial, 'lunch', { ...shop, cost: 33 }, plan, date), initial)
  const removed = chooseRestaurantState(next, 'lunch', null, next.todayMeals, date)
  assert.doesNotMatch(render(removed), /测试素食店/)
})

test('换菜清理对应餐厅，已确认的餐次和商家不会被重新出餐覆盖', () => {
  const initial = rollDay(state(120), date)
  const dinner = chooseRestaurantState(initial, 'dinner', shop, initial.todayMeals, date)
  const lunch = chooseRestaurantState(dinner, 'lunch', shop, dinner.todayMeals, date)
  const confirmed = confirmMealState(lunch, 'lunch', date)
  assert.equal(chooseRestaurantState(confirmed, 'lunch', null, confirmed.todayMeals, date), confirmed)
  const swapped = swapMealState(confirmed, 'dinner', date)
  assert.notEqual(swapped.todayMeals.dinner.id, confirmed.todayMeals.dinner.id)
  assert.deepEqual(swapped.todayMeals.restaurants, { lunch: shop })
  const regenerated = regenerate(confirmed, 125, DEFAULT_RATIOS, date)
  assert.deepEqual(regenerated.todayMeals.restaurants, { lunch: shop })
  assert.equal(regenerated.points, initial.points + 10)
})

test('按保存的餐次比例及其他餐次预留额计算上限，纯素优先检索素食', () => {
  const plan = generateDayMeals(80, DEFAULT_RATIOS, '纯素', date)
  // Fix the other two prices so this test exercises both share and remainder caps.
  plan.breakfast = MEAL_CATALOG.find(m => m.id === 'd3')
  plan.dinner = MEAL_CATALOG.find(m => m.id === 'd11')
  const url = new URL(mealMapLink(plan, 'breakfast'), 'http://localhost')
  assert.equal(resolveMealSearch(url.search, plan, date).term, '素食')
  assert.equal(mealLimit(plan, 'lunch', 80), 32)
  plan.rules.ratios = { breakfast: 10, lunch: 70, dinner: 20 }
  assert.equal(mealLimit(plan, 'lunch', 80), 41)
  plan.restaurants = { dinner: { ...shop, cost: 30 } }
  assert.equal(mealLimit(plan, 'lunch', 80), 35)
  plan.restaurants.dinner.cost = null
  assert.equal(mealLimit(plan, 'lunch', 80), 41)
})

test('未知忌口与非法预算暂停生成', () => {
  for (const note of ['花生过敏', '不吃牛肉', '少油', '素食、鸡蛋过敏']) {
    const p = generateDayMeals(80, DEFAULT_RATIOS, note, date)
    assert.equal(planTotal(p), 0)
    assert(planIssues(p, 80, note).some(issue => issue.includes('暂不支持')))
  }
  for (const budget of [0, -1, NaN, Infinity, 301]) assert.equal(planTotal(generateDayMeals(budget, DEFAULT_RATIOS, '', date)), 0)
})
test('旧状态冲突可见且不能确认，不静默重写已有记录', () => {
  const legacy = state(20, '素食')
  legacy.todayMeals = { date, breakfast: MEAL_CATALOG.find(m => m.id === 'd3'), lunch: MEAL_CATALOG.find(m => m.id === 'd17'), dinner: MEAL_CATALOG.find(m => m.id === 'd20'), confirmed: {} }
  assert.equal(rollDay(legacy, date), legacy)
  assert.equal(planTotal(legacy.todayMeals), 71)
  assert.equal(planIssues(legacy.todayMeals, 20, '素食').length, 2)
  assert.equal(confirmMealState(legacy, 'lunch', date).points, 75)
})
test('重生成、换餐、编辑档案不能重领确认积分，历史不丢', () => {
  let current = regenerate(state(), 80, DEFAULT_RATIOS, date)
  current = confirmMealState(current, 'lunch', date)
  assert.equal(current.points, 85)
  const recorded = current.todayMeals.lunch
  current = regenerate(current, 80, DEFAULT_RATIOS, date)
  current = swapMealState(current, 'lunch', date)
  assert.deepEqual(current.todayMeals.lunch, recorded)
  assert.equal(confirmMealState(current, 'lunch', date).points, 85)
  current = regenerate({ ...current, profile: { ...current.profile, dietaryNotes: '纯素' } }, 20, DEFAULT_RATIOS, date)
  assert.deepEqual(current.todayMeals.lunch, recorded)
  assert.equal(current.checkIns.length, 1)
  assert.deepEqual(current.completedExercises[date], ['e1'])
  assert.equal(current.points, 85)
  assert(planIssues(current.todayMeals, 20, '纯素').length > 0)
})
test('跨日归档仅一次，新餐单按档案生成且不继承确认', () => {
  let current = confirmMealState(regenerate(state(), 80, DEFAULT_RATIOS, date), 'breakfast', date)
  const yesterday = current.todayMeals
  current = rollDay(current, '2026-09-10')
  assert.deepEqual(current.mealHistory, [yesterday])
  assert.deepEqual(current.todayMeals.confirmed, {})
  assert.equal(rollDay(current, '2026-09-10').mealHistory.length, 1)
  assert.equal(current.points, 85)
})
test('每项运动指导总时长等于卡片时长，包含具体动作', () => {
  for (const ex of EXERCISES) {
    assert.equal(ex.steps.reduce((sum, step) => sum + step.seconds, 0), ex.durationMin * 60, ex.name)
    assert(ex.steps.every(step => step.seconds > 0 && step.instruction.length > 0))
  }
})

test('平价餐单低于最低预算时报告差额，达到门槛可生成完整三餐', () => {
  assert.equal(minimumMealBudget('不吃辣', null, date), 26)
  const unavailable = generateDayMeals(25, DEFAULT_RATIOS, '不吃辣', date)
  assert(planIssues(unavailable, 25, '不吃辣').some(issue => issue.includes('还差 ¥1')))
  const available = generateDayMeals(26, DEFAULT_RATIOS, '不吃辣', date)
  assert(SLOTS.every(slot => available[slot] && !available[slot].spicy))
  assert.equal(planTotal(available), 26)
  assert.deepEqual(planIssues(available, 26, '不吃辣'), [])
  available.confirmed.lunch = true
  available.lunch = MEAL_CATALOG.find(m => m.id === 'd6')
  assert.equal(minimumMealBudget('不吃辣', available, date), 48)
  assert.equal(minimumMealBudget('不吃辣', available, '2026-09-10'), 26)
  assert.equal(minimumMealBudget('花生过敏', available, date), null)
})

test('跨日操作只归档，不确认或替换新一天的餐次', () => {
  const before = regenerate(state(), 80, DEFAULT_RATIOS, date)
  const tomorrow = '2026-09-10'
  const rolled = rollDay(before, tomorrow)
  for (const action of [confirmMealState, swapMealState]) {
    const after = action(before, 'lunch', tomorrow)
    assert.deepEqual(after.mealHistory, [before.todayMeals])
    assert.equal(after.todayMeals.date, tomorrow)
    assert.deepEqual(after.todayMeals.confirmed, {})
    assert.equal(after.points, before.points)
    assert.equal(action(rolled, 'lunch', tomorrow, before.todayMeals), rolled)
  }
})

test('同日换餐后旧卡片不能确认新菜品，当前卡片仍可确认', () => {
  const before = regenerate(state(), 100, DEFAULT_RATIOS, date)
  const after = swapMealState(before, 'lunch', date)
  assert.notEqual(before.todayMeals.lunch.id, after.todayMeals.lunch.id)
  assert.equal(confirmMealState(after, 'lunch', date, before.todayMeals), after)
  assert.equal(swapMealState(after, 'lunch', date, before.todayMeals), after)
  assert.equal(confirmMealState(after, 'lunch', date, after.todayMeals).points, 85)
})

test('两种演示身份均可换未确认餐，会员确认积分翻倍', () => {
  for (const isMember of [false, true]) {
    const before = regenerate({ ...state(), isMember }, 100, DEFAULT_RATIOS, date)
    const swapped = swapMealState(before, 'lunch', date)
    assert.notEqual(swapped.todayMeals.lunch.id, before.todayMeals.lunch.id)
    const confirmed = confirmMealState(swapped, 'lunch', date)
    assert.equal(confirmed.points - before.points, isMember ? 20 : 10)
    assert.equal(swapMealState(confirmed, 'lunch', date), confirmed)
  }
})

const { adjustRatio, splitBudget, validRatios } = await import('../src/data/mealBudget.ts')
test('55 元连续调整复现路径及所有滑块整数值均不越界，按分守恒', () => {
  let ratios = DEFAULT_RATIOS
  const changes = [['breakfast', 70], ['dinner', 5], ['lunch', 70], ['breakfast', 70], ['lunch', 70]]
  for (const slot of SLOTS) for (let i = 5; i <= 70; i++) changes.push([slot, i])
  for (const [slot, value] of changes) {
    ratios = adjustRatio(ratios, slot, value)
    assert.equal(ratios[slot], value)
    assert.equal(SLOTS.reduce((sum, key) => sum + ratios[key], 0), 100)
    assert(SLOTS.every(key => ratios[key] >= 5 && ratios[key] <= 70))
    for (const budget of [20, 55, 55.01, 299.99, 300]) {
      const amounts = Object.values(splitBudget(budget, ratios))
      assert(amounts.every(amount => amount >= 0))
      assert.equal(amounts.reduce((sum, n) => sum + Math.round(n * 100), 0), Math.round(budget * 100))
    }
  }
})

test('历史越界比例不再产生负值，调整后恢复合法比例', () => {
  const broken = { breakfast: 30, lunch: 70, dinner: 0 }
  assert.equal(validRatios(broken), false)
  assert.deepEqual(splitBudget(55, broken), splitBudget(55, DEFAULT_RATIOS))
  assert(validRatios(adjustRatio(broken, 'lunch', 70)))
  assert.deepEqual(regenerate(state(), 55, broken, date).todayMeals.rules.ratios, DEFAULT_RATIOS)
})

const { weekPlansFrom } = await import('../src/data/weekPlans.ts')
test('跨日、跨年、闰日和夏令时切换时，重叠日期的计划不变', () => {
  for (const start of [date, '2026-12-31', '2028-02-28', '2026-03-08', '2026-11-01']) {
    const first = weekPlansFrom(start)
    const next = weekPlansFrom(first[1].date)
    assert.equal(new Set(first.map(plan => plan.date)).size, 7)
    assert.notDeepEqual(first[0].exerciseIds, next[0].exerciseIds)
    assert.notEqual(first[0].dietFocus, next[0].dietFocus)
    for (let i = 0; i < 6; i++) {
      assert.equal(first[i+1].date, next[i].date)
      assert.equal(first[i+1].dietFocus, next[i].dietFocus)
      assert.deepEqual(first[i+1].exerciseIds, next[i].exerciseIds)
      assert.equal(next[i].isToday, i === 0)
    }
  }
})

const { Membership } = await import('../src/pages/Membership.tsx')
const { WeekPlan } = await import('../src/pages/WeekPlan.tsx')

test('会员页和七日页只展示已实现权益，免费可见 3 天、演示会员 7 天', () => {
  for (const isMember of [false, true]) {
    const value = { ...state(), isMember, weekPlans: weekPlansFrom(date), todayCompletedExercises: [] }
    const render = Page => renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(AppContext.Provider, { value }, createElement(Page))),
    )
    const membership = render(Membership)
    const week = render(WeekPlan)
    assert.doesNotMatch(membership + week, /有限换餐|无限换餐|动态调整|阶段奖励|专属饮食/)
    assert.match(membership, /积分加倍/)
    assert.equal(membership.match(/更换未确认餐次/g)?.length, 2)
    assert.equal(week.match(/class="diet-focus"/g)?.length, isMember ? 7 : 3)
  }
})

test('浏览器拒绝读取存储时应用仍能渲染，并提示暂停保存', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('denied', 'SecurityError') },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const { AppProvider } = await import('../src/store/AppProvider.tsx')
  const html = renderToStaticMarkup(createElement(AppProvider, null, createElement('main', null, '页面内容')))
  assert.match(html, /暂停保存/)
  assert.match(html, /页面内容/)
})

const { checkInPoints, recordCheckIn } = await import('../src/store/checkIn.ts')
const { Home } = await import('../src/pages/Home.tsx')
const { CheckInModal } = await import('../src/components/CheckInModal.tsx')

test('昨日打卡表单不能提交到今天，重新填写后仅奖励一次', () => {
  const before = state()
  const stale = { date: '2026-09-08', moved: false, ate: true, energy: 4 }
  const empty = { ...before, checkIns: [] }
  assert.equal(recordCheckIn(empty, stale, date), empty)
  const current = { ...stale, date }
  const next = recordCheckIn(empty, current, date)
  assert.equal(next.points, empty.points + 20)
  assert.deepEqual(next.checkIns, [{ ...current, moved: true }])
  assert.equal(recordCheckIn(next, current, date), next)
})

test('首页与打卡弹窗的奖励提示和实际积分一致', () => {
  for (const isMember of [false, true]) {
    const value = { ...state(), isMember, checkIns: [], weekPlans: weekPlansFrom(date), todayCompletedExercises: [] }
    const render = page => renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(AppContext.Provider, { value }, page)),
    )
    const gain = isMember ? 40 : 20
    assert.equal(checkInPoints(isMember), gain)
    assert(render(createElement(Home)).includes('立即打卡反馈 +' + gain))
    assert(render(createElement(CheckInModal, { open: true })).includes('提交打卡 +' + gain))
    const next = recordCheckIn(value, { date, ate: true, moved: false, energy: 3 }, date)
    assert.equal(next.points - value.points, gain)
  }
})

const { Layout } = await import('../src/components/Layout.tsx')
const { Exercise } = await import('../src/pages/Exercise.tsx')
const { Meals } = await import('../src/pages/Meals.tsx')

function renderWorkspace(Page, route, overrides = {}) {
  const value = { ...state(), weekPlans: weekPlansFrom(date), todayCompletedExercises: [],
    todayMeals: generateDayMeals(80, DEFAULT_RATIOS, '', date), weekCheckInCount: 1, ...overrides }
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [route] },
    createElement(AppContext.Provider, { value }, createElement(Page))))
}

test('五个主页面始终使用同一导航，餐次地图链接仍高亮地图', () => {
  const routes = ['/', '/week', '/meals', '/exercise', '/map?meal=lunch']
  for (const [index, route] of routes.entries()) {
    const html = renderWorkspace(Layout, route)
    const tabs = html.split('aria-label="主导航"')[1].split('</nav>')[0].match(/<a [^>]+>/g)
    assert.equal(tabs.length, 6)
    assert.equal(tabs.filter(t => t.includes('aria-current="page"')).length, 1)
    assert.match(tabs[index], /aria-current="page"/)
  }
})

test('今日与七日的计划完成数只计算计划内动作，运动列表保留全部项目', () => {
  const ids = weekPlansFrom(date)[0].exerciseIds
  const other = EXERCISES.find(ex => !ids.includes(ex.id))
  const done = { todayCompletedExercises: [ids[0], other.id] }
  const home = renderWorkspace(Home, '/', done)
  const week = renderWorkspace(WeekPlan, '/week', done)
  const exercise = renderWorkspace(Exercise, '/exercise', done)
  assert.ok(home.includes('计划内运动</span><strong>1<small> / ' + ids.length))
  assert.ok(week.includes('已做 1 / ' + ids.length))
  assert.ok(week.includes('/exercise#' + ids[0]))
  assert.ok(exercise.includes('今日完成 2 项'))
  assert.equal(exercise.match(/<article /g)?.length, EXERCISES.length)
  assert.equal(exercise.match(/今日已完成/g)?.length, 2)
  assert.doesNotMatch(exercise, /确认完成|10 分钟 · 10 分钟/)
})

test('有餐单时手机预算默认折叠，三餐找店和确认入口仍可用', () => {
  const html = renderWorkspace(Meals, '/meals')
  assert.match(html, /aria-expanded="false" aria-controls="budget-settings"/)
  assert.equal(html.match(/class="meal-find"/g)?.length, 3)
  assert.equal(html.match(/我已用餐/g)?.length, 3)
  assert.match(renderWorkspace(Meals, '/meals', { todayMeals: null }), /aria-expanded="true" aria-controls="budget-settings"/)
})

const { restoreSchedule, syncDay, startCycle, swapExerciseState, updateSchedule, visibleWeek, review, saveMenuDraft } = await import('../src/store/planCycle.ts')
const { reconcileState } = await import('../src/store/storage.ts')
const { addDaysISO } = await import('../src/data/meals.ts')
const cycleState = (options = {}) => syncDay({ ...state(), completedExercises: {}, checkIns: [],
  profile: { ...state().profile, ...options } }, date)

test('旧档案首次生成七日安排，沿用当日餐单和全部旧记录，刷新不重新抽取', () => {
  const legacy = confirmMealState(rollDay(state(), date), 'breakfast', date)
  const next = syncDay(legacy, date)
  assert.equal(next.todayMeals, legacy.todayMeals)
  for (const key of ['points','completedExercises','mealHistory','checkIns']) assert.equal(next[key], legacy[key])
  assert.deepEqual(next.cycle.days.map(d => d.date), Array.from({length:7}, (_,i) => addDaysISO(date,i)))
  assert.equal(syncDay(next,date), next)
  assert.deepEqual(syncDay(JSON.parse(JSON.stringify(next)), date), next)
})

test('档案约束七天餐单与运动，久坐和外卖影响排序及提醒，年龄不改变动作', () => {
  const a = cycleState({ exercisePreference: '力量', dietaryNotes:'不吃辣', dailyBudget:65, sitHours:'10+' })
  const b = cycleState({ exercisePreference: '力量', sitHours:'6-8', takeoutFreq:'几乎每天' })
  const c = cycleState({ exercisePreference: '力量', sitHours:'10+', ageBand:'46-55' })
  for (const [i, d] of a.cycle.days.entries()) {
    assert.deepEqual(planIssues(d.menu ?? a.todayMeals,65,'不吃辣'),[])
    assert.equal(new Set(d.exerciseIds).size,2)
    assert.ok(['力量','核心'].includes(EXERCISES.find(e=>e.id===d.exerciseIds[0]).category))
    assert.deepEqual(c.cycle.days[i].exerciseIds,d.exerciseIds)
    assert.notEqual(d.dietFocus,b.cycle.days[i].dietFocus)
  }
  assert.notDeepEqual(a.cycle.days.map(d=>d.exerciseIds),b.cycle.days.map(d=>d.exerciseIds))
})

test('跨日按原定日期接续，跳过的日期不补打卡、不编造用餐，过期不自动续', () => {
  const a = cycleState()
  const b = syncDay(a,addDaysISO(date,1))
  assert.equal(b.todayMeals,a.cycle.days[1].menu)
  assert.equal(visibleWeek(b.cycle.days,b.todayMeals.date).findIndex(d=>d.isToday),1)
  const end = syncDay(b, addDaysISO(date,6))
  assert.deepEqual(end.mealHistory,[a.todayMeals,b.todayMeals])
  assert.equal(startCycle(end,end.todayMeals.date), end)
  const waiting = syncDay(end,addDaysISO(date,9))
  assert.equal(waiting.cycle.start,date)
  assert.equal(visibleWeek(waiting.cycle.days,waiting.todayMeals.date).some(d=>d.isToday),false)
  const logged = confirmMealState(waiting,'lunch',waiting.todayMeals.date)
  const next = startCycle(logged,logged.todayMeals.date)
  assert.equal(next.cycle.previousStart,date)
  assert.equal(next.cycle.start,logged.todayMeals.date)
  assert.equal(next.todayMeals,logged.todayMeals)
  assert.equal(next.points,logged.points)
  assert.equal(review(next,date).meals,0)
  assert.equal(review(next,next.cycle.start).meals,1)
})

test('临时换动作和换餐仅限今天，不能替换已做、重复或无效动作', () => {
  const a = cycleState()
  const [first, second] = a.cycle.days[0].exerciseIds
  const other = EXERCISES.find(ex=>![first,second].includes(ex.id)).id
  const b = swapExerciseState(a,date,first,other)
  assert.deepEqual(b.cycle.days[0].exerciseIds,[other,second])
  assert.deepEqual(b.cycle.days.slice(1),a.cycle.days.slice(1))
  assert.equal(swapMealState(b,'breakfast',date).cycle,b.cycle)
  const done = { ...b, completedExercises:{[date]:[other,first]} }
  for (const [before,after] of [[other,first],[second,first],[second,other],[second,'invalid']])
    assert.equal(swapExerciseState(done,date,before,after),done)
  assert.equal(swapExerciseState(a,addDaysISO(date,1),first,other),a)
})

test('重新规划只影响剩余天数，保留已确认商家、运动、打卡、历史与积分', () => {
  const tomorrow = addDaysISO(date,1)
  const a = syncDay(cycleState(), tomorrow)
  const confirmed = confirmMealState(a,'breakfast',tomorrow)
  const id = a.cycle.days[1].exerciseIds[0]
  const b = recordCheckIn({ ...confirmed, completedExercises:{[tomorrow]:[id]},
    todayMeals: { ...confirmed.todayMeals, restaurants:{ breakfast:{id:'fixture'} } }
  }, {date:tomorrow, ate:true,moved:true,energy:4},tomorrow)
  const c = updateSchedule(b,b.profile,tomorrow,undefined,true)
  assert.equal(c.cycle.days[0],b.cycle.days[0])
  assert.equal(c.cycle.days[1].exerciseIds[0],id)
  assert.notEqual(c.cycle.days[1].exerciseIds[1],b.cycle.days[1].exerciseIds[1])
  assert.equal(c.todayMeals.breakfast,b.todayMeals.breakfast)
  assert.deepEqual(c.todayMeals.restaurants,b.todayMeals.restaurants)
  for (const key of ['points','completedExercises','mealHistory','checkIns']) assert.equal(c[key],b[key])
  assert.deepEqual(review(c,date),{meals:1,exercises:1,count:1,energy:'4.0'})
})

test('新预算和比例联动后续餐单，运动偏好单独生效，不支持的忌口不生成虚假搭配', () => {
  const a = cycleState()
  const ratios = { breakfast:25, lunch:45, dinner:30 }
  const menu = generateDayMeals(60,ratios,'',date)
  const b = updateSchedule(a,{...a.profile,dailyBudget:60},date,menu)
  assert.equal(b.todayMeals,menu)
  for(const d of b.cycle.days.slice(1)) {
    assert.deepEqual(d.menu.rules, {budget:60,note:'',ratios})
    assert.ok(planTotal(d.menu)<=60)
  }
  const c = updateSchedule(b,{...b.profile,exercisePreference:'拉伸放松'},date)
  assert.equal(b.todayMeals,c.todayMeals)
  assert.equal(b.cycle.days[3].menu,c.cycle.days[3].menu)
  const d = updateSchedule(c,{...c.profile,dietaryNotes:'不吃香菜'},date)
  assert.ok([d.todayMeals,...d.cycle.days.slice(1).map(day=>day.menu)].every(m=>!m.breakfast && !m.lunch && !m.dinner))
})

test('打卡反馈不算作完成数，历史可查，免费窗口按当日移动，等待期可续', () => {
  const a = recordCheckIn(cycleState(),{date,ate:true,moved:true,energy:5},date)
  assert.deepEqual(review(a,date),{meals:0,exercises:0,count:1,energy:'5.0'})
  for(const n of [1,4,6,7]) {
    const b = syncDay(a,addDaysISO(date,n))
    const weekPlans = visibleWeek(b.cycle.days,b.todayMeals.date)
    const html = renderWorkspace(WeekPlan,'/week',{...b,weekPlans})
    assert.equal((html.match(/class="diet-focus"/g) ?? []).length,Math.min(3,7-n))
    assert.match(html,/精力 5 \/ 5/)
    assert.equal(html.includes('开启下一期'),n===7)
    assert.equal(html.includes('确认重新规划'),false)
    if(n===7) assert.doesNotMatch(renderWorkspace(Home,'/',{...b,weekPlans}),/计划内运动/)
  }
})

test('跨标签页同时换动作与记完成时不覆盖，独立打卡仍能合并', () => {
  const a = cycleState()
  const ids = a.cycle.days[0].exerciseIds
  const b = swapExerciseState(a,date,ids[0],EXERCISES.find(e=>!ids.includes(e.id)).id)
  const done = {...a,completedExercises:{[date]:[ids[0]]}}
  assert.equal(reconcileState(a,b,done),null)
  const checked = recordCheckIn(a,{date,ate:false,moved:false,energy:3},date)
  assert.deepEqual(reconcileState(a,b,checked),{...checked,cycle:b.cycle})
})

test('旧版今日计划已完成的动作在迁移后仍在计划内', () => {
  const [a,b] = weekPlansFrom(date)[0].exerciseIds
  for (const done of [[a],[b],[a,b]]) {
    const next = syncDay({...state(),completedExercises:{[date]:done}},date)
    assert.deepEqual(next.cycle.days[0].exerciseIds.filter(id=>done.includes(id)),done)
    assert.equal(next.points,state().points)
  }
})

test('日期往返不丢已确认记录，已确认餐次不能再获积分', () => {
  const a = confirmMealState(cycleState(),'lunch',date)
  const b = syncDay(a,addDaysISO(date,1))
  const c = syncDay(b,date)
  assert.equal(c.todayMeals,a.todayMeals)
  assert.equal(confirmMealState(c,'lunch',date).points,a.points)
  const d = syncDay(c,addDaysISO(date,1))
  assert.equal(d.todayMeals,b.todayMeals)
  assert.deepEqual(d.mealHistory,[a.todayMeals])
})

test('上期回顾和更早记录可以查到已完成项目，没打卡不显示虚构精力', () => {
  const a = confirmMealState(cycleState(),'lunch',date)
  const day = addDaysISO(date,8)
  const next = startCycle(syncDay(a,day),day)
  const html = renderWorkspace(WeekPlan,'/week',{ ...next,weekPlans:visibleWeek(next.cycle.days,day) })
  assert.match(html,/上期回顾/)
  assert.match(html,/更早的记录/)
  assert.match(html,/暂无反馈/)
  assert.ok(html.includes(a.todayMeals.lunch.name))
})

test('无法核验的备注直接展开出餐编辑器，重试是按钮，空餐单不报零元', () => {
  const initial = cycleState({ dietaryNotes:'不吃香菜' })
  const html = renderWorkspace(Meals,'/meals',initial)
  assert.match(html,/aria-expanded="true" aria-controls="budget-settings"/)
  assert.match(html,/aria-invalid="true" aria-describedby="diet-feedback"/)
  assert.match(html,/<button[^>]*>重新出餐<\/button>/)
  assert.doesNotMatch(html,/<a [^>]*>重新出餐|暂无符合当前条件的推荐|<strong>¥0<\/strong>/)
  assert.match(html,/待生成/)
  assert.match(renderWorkspace(Home,'/',initial),/href="\/meals"[^>]*>核对要求并出餐/)
})

test('出餐页核对档案后一次保存实际三餐，剩余日期采用新备注和预算', () => {
  const before = cycleState({ dietaryNotes:'不吃香菜' })
  const draft = generateDayMeals(52,DEFAULT_RATIOS,'素食、不吃辣',date,before.todayMeals)
  assert.equal(before.profile.dietaryNotes,'不吃香菜')
  assert.equal(before.todayMeals.lunch,null)
  const next = saveMenuDraft(before,draft,before.todayMeals,date)
  assert.equal(next.profile.dietaryNotes,'素食、不吃辣')
  assert.equal(next.profile.dailyBudget,52)
  assert.equal(next.todayMeals,draft)
  for(const menu of [draft,...next.cycle.days.slice(1).map(day=>day.menu)]) {
    assert.deepEqual(planIssues(menu,52,'素食、不吃辣'),[])
    assert.ok(SLOTS.every(slot=>menu[slot] && fitsDiet(menu[slot],'素食、不吃辣')))
    assert.equal(menu.rules.budget,52)
    assert.equal(menu.rules.note,'素食、不吃辣')
  }
  const page = renderWorkspace(Meals,'/meals',next)
  assert.equal(page.match(/class="meal-name"/g)?.length,3)
  assert.doesNotMatch(page,/重新出餐|待生成/)
})

test('未核验忌口、预算不足、跨日和过期草稿都不覆盖档案与已保存餐单', () => {
  const before = cycleState({dietaryNotes:'不吃辣'})
  const current = before.todayMeals
  for (const [budget,note] of [[80,'不吃香菜'],[20,'不吃辣'],[60,'纯素、花生过敏']]) {
    const draft = generateDayMeals(budget,DEFAULT_RATIOS,note,date,current)
    assert.equal(saveMenuDraft(before,draft,current,date),before)
  }
  const valid = generateDayMeals(80,DEFAULT_RATIOS,'纯素',date,current)
  assert.equal(saveMenuDraft(before,valid,current,addDaysISO(date,1)),before)
  assert.equal(saveMenuDraft(before,valid,{...current},date),before)
})

test('出餐页修改要求后不重置已确认餐厅、积分和打卡', () => {
  const initial = cycleState({dietaryNotes:'纯素、不吃辣'})
  const selected = {...initial, todayMeals:{...initial.todayMeals,restaurants:{lunch:{id:'fixture'}}}}
  const confirmed = confirmMealState(selected,'lunch',date)
  const before = recordCheckIn(confirmed,{date,ate:true,moved:false,energy:3},date)
  const draft = generateDayMeals(75,DEFAULT_RATIOS,'不吃辣',date,before.todayMeals)
  const next = saveMenuDraft(before,draft,before.todayMeals,date)
  assert.equal(next.profile.dietaryNotes,'不吃辣')
  assert.equal(next.todayMeals.lunch,before.todayMeals.lunch)
  assert.equal(next.todayMeals.confirmed.lunch,true)
  assert.deepEqual(next.todayMeals.restaurants,before.todayMeals.restaurants)
  assert.equal(next.points,before.points)
  assert.equal(next.checkIns,before.checkIns)
})

test('能吃辣只表示允许，不限制也不优先，不能覆盖其他忌口', () => {
  for (const note of ['吃辣','辣','吃辣的','能吃辣','可以吃辣','可吃辣']) {
    assert.equal(parseDiet(note).acceptsSpicy,true)
    assert.equal(parseDiet(note).unsupported,false)
    assert.equal(minimumMealBudget(note),minimumMealBudget(''))
    assert.ok(MEAL_CATALOG.every(item=>fitsDiet(item,note)===fitsDiet(item,'')))
    const plan = generateDayMeals(60,DEFAULT_RATIOS,note,date)
    assert.ok(SLOTS.every(slot=>plan[slot]))
    assert.deepEqual(planIssues(plan,60,note),[])
  }
  for(const note of ['不吃辣','不能吃辣','不吃辣、吃辣','忌辣']) {
    assert.equal(parseDiet(note).noSpicy,true)
    assert.equal(parseDiet(note).acceptsSpicy,false)
    assert.ok(MEAL_CATALOG.filter(m=>m.spicy).every(m=>!fitsDiet(m,note)))
  }
  for(const note of ['辣椒过敏','吃辣，花生过敏','不能吃辣椒','吃辣、不吃牛肉','不 吃辣']) {
    assert.equal(parseDiet(note).unsupported,true)
    assert.equal(minimumMealBudget(note),null)
  }
  assert.ok(MEAL_CATALOG.every(m=>fitsDiet(m,'吃辣、纯素')===m.vegan))
})

test('平价搭配在预算内生成，未指定辣味优先时同一次抽取结果相同', () => {
  for (const budget of [26,30,35,40,45,50,52,65]) {
    for (const draw of [0,0.25,0.5,0.99]) {
      const pick = note => generateDayMeals(budget,DEFAULT_RATIOS,note,date,null,false,()=>draw)
      const a = pick('吃辣')
      const b = pick('')
      assert.deepEqual(SLOTS.map(slot=>a[slot].id),SLOTS.map(slot=>b[slot].id))
      assert.ok(planTotal(a)<=budget)
      assert.deepEqual(planIssues(a,budget,'吃辣'),[])
    }
  }
  const current = cycleState({dailyBudget:30,dietaryNotes:'吃辣'})
  const html = renderWorkspace(Meals,'/meals',current)
  assert.equal(html.match(/估算 ¥/g)?.length,3)
  assert.match(html,/非商家报价/)
})

test('旧版空餐单首次加载按原预算补回今天和后续日期，不覆盖已选菜品或历史', () => {
  const a = cycleState({dailyBudget:30,dietaryNotes:'吃辣'})
  const blank = m => ({...m,breakfast:null,lunch:null,dinner:null})
  const legacy = { ...a, todayMeals:blank(a.todayMeals),cycle:{...a.cycle,
    days:a.cycle.days.map((d,i)=>i>1 ? {...d,menu:blank(d.menu)} : d) } }
  const current = restoreSchedule(legacy,date)
  assert.equal(current.profile,legacy.profile)
  assert.equal(current.cycle.days[1],legacy.cycle.days[1])
  for(const m of [current.todayMeals,...current.cycle.days.slice(1).map(d=>d.menu)]) {
    assert.deepEqual(planIssues(m,30,'吃辣'),[])
    assert.ok(planTotal(m)<=30)
  }
  for(const field of ['mealHistory','completedExercises','points','checkIns']) assert.equal(current[field],legacy[field])
  assert.equal(restoreSchedule(current,date),current)
  assert.deepEqual(restoreSchedule(legacy,date),current)
  for(const inputs of [{dailyBudget:20},{dietaryNotes:'花生过敏'}]) {
    const blocked = cycleState(inputs)
    assert.equal(restoreSchedule(blocked,date),blocked)
  }
})

test('超预算时只提示精确差额，不输出超额餐单或自动变更已保存预算', () => {
  const budget = 25.99
  const a = cycleState({dailyBudget:budget,dietaryNotes:'吃辣'})
  const displayed = planIssues(a.todayMeals,budget,'吃辣')
  assert.ok(displayed.some(text=>text.includes('还差 ¥0.01。')))
  assert.equal(a.profile.dailyBudget,budget)
  assert.ok([a.todayMeals,...a.cycle.days.slice(1).map(day=>day.menu)].every(m=>SLOTS.every(s=>!m[s])))
  assert.equal(restoreSchedule(a,date),a)
})

test('预算不够时只提供明确接受和拒绝，条件不可核验时不提议加价', () => {
  const low = cycleState({dailyBudget:20})
  const html = renderWorkspace(Meals,'/meals',low)
  assert.match(html,/最低估算 <strong>¥26<\/strong>，还差 ¥6/)
  assert.match(html,/接受 ¥26 并生成今日三餐/)
  assert.match(html,/不接受，暂不生成/)
  assert.match(html,/未评估营养均衡/)
  assert.doesNotMatch(html,/>生成今日三餐<|>重新出餐<|填入最低预算/)
  const unknown = cycleState({dailyBudget:20,dietaryNotes:'花生过敏'})
  assert.doesNotMatch(renderWorkspace(Meals,'/meals',unknown),/接受 ¥/)
})

test('确认最低估算只影响当天，可记录与选店，刷新及重排不改档案，次日恢复', () => {
  const a = cycleState({dailyBudget:20,dietaryNotes:'吃辣'})
  const ratios = {breakfast:25,lunch:35,dinner:40}
  const offer = generateDayMeals(26,ratios,'不吃辣',date,a.todayMeals)
  const menu = {...offer,todayOnly:{requested:20,usualRatios:ratios}}
  const b = saveMenuDraft(a,menu,a.todayMeals,date)
  assert.equal(b.profile,a.profile)
  assert.equal(b.cycle,a.cycle)
  assert.equal(b.points,a.points)
  assert.deepEqual(b.todayMeals.todayOnly.usualRatios,DEFAULT_RATIOS)
  assert.equal(mealProfile(b.profile,b.todayMeals).dailyBudget,26)
  assert.equal(mealProfile(b.profile,b.todayMeals).dietaryNotes,'不吃辣')
  assert.equal(b.profile.dietaryNotes,'吃辣')
  assert.deepEqual(restoreSchedule(JSON.parse(JSON.stringify(b)),date),b)
  assert.match(renderWorkspace(Meals,'/meals',b),/今日临时预算/)
  const chosen = chooseRestaurantState(b,'lunch',{...shop,cost:9},b.todayMeals,date)
  assert.equal(chosen.todayMeals.restaurants.lunch.id,shop.id)
  const confirmed = confirmMealState(chosen,'lunch',date)
  assert.equal(confirmed.points,b.points+10)
  assert.equal(confirmMealState(confirmed,'lunch',date),confirmed)
  const planned = updateSchedule(confirmed,confirmed.profile,date,undefined,true)
  assert.equal(planned.todayMeals,confirmed.todayMeals)
  assert.equal(planned.cycle.days[1].menu.rules.budget,20)
  assert.deepEqual(planned.cycle.days[1].menu.rules.ratios,DEFAULT_RATIOS)
  for (const delta of [1,8]) {
    const next = syncDay(planned,addDaysISO(date,delta))
    assert.equal(next.todayMeals.todayOnly,undefined)
    assert.deepEqual(next.todayMeals.rules,{budget:20,note:'吃辣',ratios:DEFAULT_RATIOS})
    assert.equal(next.todayMeals.lunch,null)
    assert.equal(next.mealHistory[0],confirmed.todayMeals)
  }
})

test('最低估价计入已确认商家，拒绝过期、超出最低价或未达最低价的临时提案', () => {
  const a = cycleState({dailyBudget:70})
  const before = {...a,todayMeals:{...a.todayMeals,confirmed:{lunch:true},restaurants:{lunch:{...shop,cost:34.5}}}}
  const minimum = minimumMealBudget('',before.todayMeals,date)
  assert.equal(minimum,50.5)
  const offer = budget => ({...generateDayMeals(budget,DEFAULT_RATIOS,'',date,before.todayMeals),
    todayOnly:{requested:30,usualRatios:DEFAULT_RATIOS}})
  for(const amount of [50,51]) assert.equal(saveMenuDraft(before,offer(amount),before.todayMeals,date),before)
  const menu = offer(minimum)
  assert.equal(saveMenuDraft(before,menu,before.todayMeals,addDaysISO(date,1)),before)
  assert.equal(saveMenuDraft(before,menu,{...before.todayMeals},date),before)
  const after = saveMenuDraft(before,menu,before.todayMeals,date)
  assert.equal(after.todayMeals.lunch,before.todayMeals.lunch)
  assert.equal(after.todayMeals.restaurants.lunch.cost,34.5)
  assert.equal(planTotal(after.todayMeals),50.5)
  assert.equal(after.profile,before.profile)
  assert.equal(after.cycle,before.cycle)
})
