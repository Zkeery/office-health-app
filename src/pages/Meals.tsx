import { StudioHeader } from '../components/StudioHeader'
import { BudgetInput } from '../components/BudgetInput'
import { Link } from 'react-router-dom'
import { useRef, useState } from 'react'
import { adjustRatio, MAX_RATIO, MIN_RATIO, splitBudget, validRatios } from '../data/mealBudget'
import { useApp } from '../store/AppContext'
import { MealCard } from '../components/MealCard'
import {
  DEFAULT_RATIOS,
  DIET_HELP,
  generateDayMeals,
  minimumMealBudget,
  todayISO,
  SLOTS,
  parseDiet,
  planIssues,
  validBudget,
} from '../data/meals'
import { MealStatus } from '../components/MealStatus'
import type { MealSlot } from '../types'

export function Meals() {
  const { profile, todayMeals } = useApp()
  return <MealsForm key={`${todayMeals?.date}:${profile?.dailyBudget}:${profile?.dietaryNotes}`} />
}

function MealsForm() {
  const { profile, todayMeals, saveMealPlan, swapMeal, confirmMeal, showToast } = useApp()
  const [budget, setBudget] = useState(profile?.dailyBudget ?? 60)
  const [ratios, setRatios] = useState(() => {
    const saved = todayMeals?.rules?.ratios
    return saved && validRatios(saved) ? saved : DEFAULT_RATIOS
  })
  const savedRatios = todayMeals?.rules?.ratios ?? DEFAULT_RATIOS
  const savedNote = profile?.dietaryNotes ?? ''
  const [draftNote, setDraftNote] = useState(savedNote)
  const note = draftNote.trim()
  const diet = parseDiet(note)
  const restrictions = [diet.vegan ? '纯素' : diet.vegetarian ? '蛋奶素' : '', diet.noSpicy && '不吃辣'].filter(Boolean)
  const hasDraft = note !== savedNote || budget !== (profile?.dailyBudget ?? 60) ||
    SLOTS.some(slot => ratios[slot] !== savedRatios[slot])
  const issues = planIssues(todayMeals, profile?.dailyBudget ?? 60, savedNote)
  const [editing, setEditing] = useState(!todayMeals || issues.length > 0)
  const settings = useRef<HTMLElement>(null)
  const minimum = minimumMealBudget(note, todayMeals)
  const [generationError, setGenerationError] = useState('')

  const split = splitBudget(budget, ratios)
  const ratioSum = ratios.breakfast + ratios.lunch + ratios.dinner

  const showIssue = (message: string, field: 'text' | 'number') => {
    setEditing(true)
    setGenerationError(message)
    showToast(message)
    requestAnimationFrame(() => {
      const input = settings.current?.querySelector<HTMLInputElement>('input[type="' + field + '"]')
      input?.focus({ preventScroll: true })
      input?.scrollIntoView({ block: 'center' })
    })
  }

  const generate = (replace: boolean) => {
    if (todayMeals && todayMeals.date !== todayISO()) {
      showToast('日期已变化，请核对今日餐单后重试')
      return
    }
    if (replace && todayMeals && SLOTS.every(slot => todayMeals.confirmed[slot])) {
      showToast('三餐均已确认，没有可更换的餐次')
      return
    }
    if (diet.unsupported) {
      showIssue('还有无法核验的饮食要求，原备注和餐单未改动。', 'text')
      return
    }
    if (!validBudget(budget) || !validRatios(ratios)) {
      showIssue('预算需为 20–300 元，比例之和需为 100%', 'number')
      return
    }
    const candidate = generateDayMeals(budget, ratios, note, todayISO(), todayMeals, replace)
    if (candidate === todayMeals) {
      setGenerationError('当前预算和饮食要求下没有其他组合，原餐单和预算已保留。')
      showToast('没有其他可选组合，未更换餐次')
      return
    }
    const problems = planIssues(candidate, budget, note)
    if (problems.length) {
      showIssue(problems.join(' '), minimum !== null && budget < minimum ? 'number' : 'text')
      return
    }
    setGenerationError('')
    saveMealPlan(candidate)
    setEditing(false)
    showToast(hasDraft ? '已保存预算和偏好，更新了剩余餐单' : '今日餐单已更新，已确认餐次保留')
    requestAnimationFrame(() => document.getElementById('meal-results')?.scrollIntoView({ block: 'start' }))
  }

  return (
    <div className="page meals-redesign">
      <StudioHeader eyebrow={<>{todayISO()}</>} title="今日餐单" description="可以先找附近餐厅，吃完再确认。" />

      <div className="meals-workspace">
      <button type="button" className="budget-toggle" aria-expanded={editing} aria-controls="budget-settings" onClick={() => setEditing(!editing)}>
        <strong>预算与偏好 · ¥{profile?.dailyBudget ?? 60} / 天</strong><span>{editing ? '收起' : hasDraft ? '有修改未保存' : '调整'}</span>
      </button>
      <section ref={settings} className="card meals-budget-panel" id="budget-settings" data-editing={editing}>
        <div className="budget-panel-heading"><div><h2>预算与偏好</h2><p>{hasDraft ? '尚未保存，原档案和餐单不变' : '保存后同步档案和本期剩余餐单'}</p></div></div>
        <div className="diet-editor">
          <label className="field">
            <span className="field-label">饮食要求</span>
            <input type="text" value={draftNote} placeholder="例如：素食、不吃辣" aria-invalid={diet.unsupported}
              aria-describedby="diet-feedback" onChange={e => { setDraftNote(e.target.value); setGenerationError('') }} />
          </label>
          <p id="diet-feedback" role="status" className={diet.unsupported ? 'err' : 'hint'}>
            {diet.unsupported ? '有要求无法核验，请保留必要忌口。' + DIET_HELP : <>
              {restrictions.length > 0 && '将按' + restrictions.join('、') + '筛选示例菜品。'}
              {diet.acceptsSpicy ? '辣或不辣都可以，按预算搭配。' : !restrictions.length && DIET_HELP}
            </>}
          </p>
          {draftNote !== savedNote && <button className="link" type="button" onClick={() => { setDraftNote(savedNote); setGenerationError('') }}>恢复原备注</button>}
        </div>
        <label className="field">
          <span className="field-label">每日餐饮预算 <span className="budget-unit">元 / 天</span></span>
          <div className="budget-wrap">
            <BudgetInput value={budget} onChange={value => { setBudget(value); setGenerationError('') }} />
          </div>
        </label>

        <details className="ratio-block" open={!issues.length}>
          <summary className="ratio-block-title">
            <span>三餐分配</span>
            <span className={`hint ${ratioSum === 100 ? '' : 'err'}`}>合计 {ratioSum}%</span>
          </summary>
          {(['breakfast', 'lunch', 'dinner'] as MealSlot[]).map((slot) => (
            <div key={slot} className="ratio-row">
              <span className="meal-tag">
                {slot === 'breakfast' ? '早' : slot === 'lunch' ? '午' : '晚'}
              </span>
              <input
                type="range"
                aria-label={`${slot === 'breakfast' ? '早餐' : slot === 'lunch' ? '午餐' : '晚餐'}比例`}
                min={MIN_RATIO}
                max={MAX_RATIO}
                value={ratios[slot]}
                onChange={(e) => {
                  const value = Number(e.target.value)
                  setGenerationError('')
                  setRatios(current => adjustRatio(current, slot, value))
                }}
              />
              <div className="ratio-meta">
                <div className="pct">{ratios[slot]}%</div>
                <div className="amt">¥{split[slot]}</div>
              </div>
            </div>
          ))}
          <p className="hint budget-save-note">找店按已保存的分配额和当天剩余预算取较小值。</p>
        </details>
        {todayMeals && SLOTS.some(slot => todayMeals.restaurants?.[slot] && !todayMeals.confirmed[slot]) &&
          <p className="hint budget-save-note">重新生成会清除未确认的备选餐厅。</p>}
        {minimum !== null && budget < minimum && <div role="status" className="summary-box">
          <p>当前示例菜单最低需要 ¥{minimum}/天，比输入预算多 ¥{minimum - budget}。这是菜单匹配限制。</p>
          {minimum <= 300 && <button type="button" className="btn ghost sm" onClick={() => { setBudget(minimum); setGenerationError('') }}>填入最低预算 ¥{minimum}</button>}
          <p className="hint">填入后需保存并生成三餐，预算才会更新。也可保留当前预算，在高德地图查找餐厅并自行核实价格。</p>
        </div>}
        {generationError && <p role="alert" className="err">{generationError}</p>}
        <div className="row gap wrap">
          <button type="button" className="btn primary grow" onClick={() => generate(false)}>
            {hasDraft ? '保存并生成三餐' : '生成今日三餐'}
          </button>
          {todayMeals && !issues.length && !hasDraft && <button type="button" className="btn ghost" onClick={() => generate(true)}>
            换未确认餐次
          </button>}
        </div>
      </section>

      <div className="meals-menu-panel" id="meal-results">
      <MealStatus onRetry={() => generate(false)} hasDraft={hasDraft} />
      <section className="section">
        <div className="section-head">
          <h2>三餐安排</h2><span className="menu-example-label">示例菜单</span>
        </div>
        {todayMeals && SLOTS.some(slot => todayMeals[slot]) ? (
          <div className="stack">
            {(['breakfast', 'lunch', 'dinner'] as MealSlot[]).map((slot) => (
              <MealCard
                key={slot}
                slot={slot}
                meal={todayMeals[slot]}
                blocked={issues.length > 0}
                confirmed={!!todayMeals.confirmed[slot]}
                onSwap={() => { setGenerationError(''); swapMeal(slot) }}
                onConfirm={() => { setGenerationError(''); confirmMeal(slot) }}
              />
            ))}
          </div>
        ) : <p className="empty-card">核对饮食要求和预算后，在这里查看早餐、午餐和晚餐。</p>}
      </section>
      <Link to="/map" className="meal-map-link"><span className="meal-map-icon">↗</span><span><strong>去附近，发现好味道</strong><small>打开高德地图，探索真实餐厅</small></span><span>→</span></Link>
      </div>
      </div>
    </div>
  )
}
