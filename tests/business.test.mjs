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
const { generateDayMeals, DEFAULT_RATIOS, SLOTS, planTotal, planIssues, MEAL_CATALOG, fitsDiet, minimumMealBudget } = await import('../src/data/meals.ts')
const { regenerate, rollDay, confirmMealState, swapMealState } = await import('../src/store/mealState.ts')
const { EXERCISES } = await import('../src/data/exercises.ts')
const date = '2026-09-09'
const state = (budget = 80, note = '') => ({ onboarded: true, profile: { ageBand: '29-35', sitHours: '8-10', takeoutFreq: '偶尔', dailyBudget: budget, dietaryNotes: note, completedAt: date }, points: 75, isMember: false, checkIns: [{ date: '2026-09-08', ate: true, moved: true, energy: 4 }], todayMeals: null, mealHistory: [], completedExercises: { [date]: ['e1'] }, weeklyCheckInTarget: 7 })

test('20元素食不伪造三餐，报告菜单最低价格', () => {
  const plan = generateDayMeals(20, DEFAULT_RATIOS, '素食', date)
  assert.equal(planTotal(plan), 0)
  assert(SLOTS.every(slot => plan[slot] === null))
  assert(planIssues(plan, 20, '素食').some(issue => issue.includes('¥52')))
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
  const sole = generateDayMeals(80, DEFAULT_RATIOS, '纯素、不吃辣', date)
  assert.equal(generateDayMeals(80, DEFAULT_RATIOS, '纯素、不吃辣', date, sole, true), sole)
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

test('40元不辣餐单显示52元门槛，达到门槛可生成完整三餐', () => {
  assert.equal(minimumMealBudget('不吃辣', null, date), 52)
  const unavailable = generateDayMeals(40, DEFAULT_RATIOS, '不吃辣', date)
  assert(planIssues(unavailable, 40, '不吃辣').some(issue => issue.includes('还差 ¥12')))
  const available = generateDayMeals(52, DEFAULT_RATIOS, '不吃辣', date)
  assert(SLOTS.every(slot => available[slot] && !available[slot].spicy))
  assert.equal(planTotal(available), 52)
  assert.deepEqual(planIssues(available, 52, '不吃辣'), [])
  available.confirmed.lunch = true
  available.lunch = MEAL_CATALOG.find(m => m.id === 'd6')
  assert.equal(minimumMealBudget('不吃辣', available, date), 62)
  assert.equal(minimumMealBudget('不吃辣', available, '2026-09-10'), 52)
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
