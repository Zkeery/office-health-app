import { StudioHeader } from '../components/StudioHeader'
import { BudgetInput } from '../components/BudgetInput'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { adjustRatio, MAX_RATIO, MIN_RATIO, splitBudget, validRatios } from '../data/mealBudget'
import { useApp } from '../store/AppContext'
import { MealCard } from '../components/MealCard'
import {
  DEFAULT_RATIOS,
  generateDayMeals,
  minimumMealBudget,
  todayISO,
  SLOTS,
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
  const hasDraft = budget !== (profile?.dailyBudget ?? 60) || SLOTS.some(slot => ratios[slot] !== savedRatios[slot])
  const [editing, setEditing] = useState(!todayMeals)
  const loading = false
  const note = profile?.dietaryNotes ?? ''
  const minimum = minimumMealBudget(note, todayMeals)
  const [generationError, setGenerationError] = useState('')

  const split = splitBudget(budget, ratios)
  const ratioSum = ratios.breakfast + ratios.lunch + ratios.dinner

  const generate = (replace: boolean) => {
    if (todayMeals && todayMeals.date !== todayISO()) {
      showToast('日期已变化，请核对今日餐单后重试')
      return
    }
    if (replace && todayMeals && SLOTS.every(slot => todayMeals.confirmed[slot])) {
      showToast('三餐均已确认，没有可更换的餐次')
      return
    }
    if (!validBudget(budget) || !validRatios(ratios)) {
      showToast('预算需为 20–300 元，比例之和需为 100%')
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
      setGenerationError(problems.join(' '))
      showToast('未生成三餐，原餐单和预算已保留')
      return
    }
    setGenerationError('')
    saveMealPlan(candidate)
    setEditing(false)
    showToast(replace ? '已更换餐单，已确认餐次保留' : '已保存预算和餐单，已确认餐次保留')
  }
  const issues = planIssues(todayMeals, profile?.dailyBudget ?? 60, note)

  return (
    <div className="page meals-redesign">
      <StudioHeader eyebrow={<>DAILY MENU · {todayISO()}</>} title="今日餐单" description="设置预算，按餐次找店。选好餐厅后，用餐记录仍需自己确认。" motif="food" />

      <div className="meals-workspace">
      <button type="button" className="budget-toggle" aria-expanded={editing} aria-controls="budget-settings" onClick={() => setEditing(!editing)}>
        <strong>预算与偏好 · ¥{profile?.dailyBudget ?? 60} / 天</strong><span>{editing ? '收起' : hasDraft ? '有修改未保存' : '调整'}</span>
      </button>
      <section className="card meals-budget-panel" id="budget-settings" data-editing={editing}>
        <div className="budget-panel-heading"><div><h2>预算与偏好</h2><p>{hasDraft ? '有修改未保存，找店仍按原预算' : '生成后保存预算和分配比例'}</p></div></div>
        <label className="field">
          <span className="field-label">每日餐饮预算 <span className="budget-unit">CNY / 天</span></span>
          <div className="budget-wrap">
            <BudgetInput value={budget} onChange={value => { setBudget(value); setGenerationError('') }} />
          </div>
        </label>

        <div className="ratio-block">
          <div className="ratio-block-title">
            <span>三餐分配</span>
            <span className={`hint ${ratioSum === 100 ? '' : 'err'}`}>合计 {ratioSum}%</span>
          </div>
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
                  setRatios(current => adjustRatio(current, slot, value))
                }}
              />
              <div className="ratio-meta">
                <div className="pct">{ratios[slot]}%</div>
                <div className="amt">¥{split[slot]}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="diet-preference"><span>饮食偏好</span><strong>{note || '无特殊要求'}</strong><Link to="/me">修改 ↗</Link></div>
        <p className="hint budget-save-note">找店按已保存的分配额和当天剩余预算取较小值。重新生成会清除未确认的备选餐厅。</p>
        {minimum !== null && budget < minimum && <div role="status" className="summary-box">
          <p>当前示例菜单最低需要 ¥{minimum}/天，比输入预算多 ¥{minimum - budget}。这是菜单匹配限制。</p>
          {minimum <= 300 && <button type="button" className="btn ghost sm" onClick={() => { setBudget(minimum); setGenerationError('') }}>填入最低预算 ¥{minimum}</button>}
          <p className="hint">填入后点击“生成三餐”才会保存预算。也可保留当前预算，在高德地图查找餐厅并自行核实价格。</p>
        </div>}
        {generationError && <p role="alert" className="err">{generationError}</p>}
        <div className="row gap wrap">
          <button type="button" className="btn primary grow" onClick={() => generate(false)} disabled={loading}>
            {loading ? '生成中…' : '生成今日三餐'}
          </button>
          <button type="button" className="btn ghost" onClick={() => generate(true)} disabled={loading || !todayMeals}>
            换未确认餐次
          </button>
        </div>
      </section>

      <div className="meals-menu-panel">
      <MealStatus />
      <section className="section">
        <div className="section-head">
          <h2>三餐安排</h2><span className="menu-example-label">示例菜单</span>
        </div>
        {!todayMeals && !loading && <div className="empty-card">输入预算后点击生成</div>}
        {loading && <div className="empty-card">正在匹配菜品…</div>}
        {todayMeals && !loading && (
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
        )}
      </section>
      <Link to="/map" className="meal-map-link"><span className="meal-map-icon">↗</span><span><strong>去附近，发现好味道</strong><small>打开高德地图，探索真实餐厅</small></span><span>→</span></Link>
      </div>
      </div>
    </div>
  )
}
