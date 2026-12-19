import { mealEstimate } from '../data/mealSearch'
import { Link } from 'react-router-dom'
import { mealProfile, planIssues, SLOTS } from '../data/meals'
import { useApp } from '../store/AppContext'

export function MealStatus({ compact = false, onRetry, hasDraft, reviewBudget }: {
  compact?: boolean
  onRetry?: () => void
  hasDraft?: boolean
  reviewBudget?: boolean
}) {
  const { todayMeals, profile: saved } = useApp()
  const profile = mealProfile(saved, todayMeals)
  const budgetLabel = todayMeals?.todayOnly ? '今日临时预算' : '每日预算'
  const issues = planIssues(todayMeals, profile?.dailyBudget ?? 60, profile?.dietaryNotes ?? '')
  const chosen = todayMeals && SLOTS.filter(slot => todayMeals.restaurants?.[slot])
  const estimate = todayMeals ? Number(SLOTS.reduce((sum, slot) => sum + mealEstimate(todayMeals, slot), 0).toFixed(2)) : 0
  const overBudget = estimate > (profile?.dailyBudget ?? 60)
  const estimateText = todayMeals && SLOTS.every(slot => todayMeals[slot]) ? '¥' + estimate : '待生成'
  return <div className="summary-box meal-summary" aria-live="polite">
    {compact ? <p className="meal-brief">预计 <strong>{estimateText}</strong>　{budgetLabel} ¥{profile?.dailyBudget ?? 60}</p> : <div className="meal-stats"><div><span>餐单预计</span><strong>{estimateText}</strong></div><div><span>{budgetLabel}</span><strong>¥{profile?.dailyBudget ?? 60}</strong></div><div><span>用餐记录</span><strong>{SLOTS.filter(s => todayMeals?.confirmed[s]).length}<small> / 3 餐</small></strong></div></div>}
    {todayMeals?.todayOnly && !compact && <p className="hint">仅今天使用，档案预算仍为 ¥{saved?.dailyBudget} / 天。</p>}
    {chosen && chosen.length > 0 && <p className={overBudget ? 'err' : 'hint'}>
      已选 {chosen.length} 餐 · 有高德人均价时按人均估算，其余按示例菜价。{overBudget && '已超出日预算，请核对。'}
    </p>}
    {!compact && !issues.length && <p className="hint">按已保存的预算和偏好找店。人均仅供参考，请向商家核实菜品和忌口。</p>}
    {issues.length > 0 && <div className="meal-recovery">
      {hasDraft ? <p>修改还未保存，当前显示的是原餐单。</p> :
        issues.map(issue => <p className="err" key={issue}>{issue}</p>)}
      {onRetry
        ? <button type="button" className="btn ghost sm" onClick={onRetry}>{reviewBudget ? '查看最低预算' : hasDraft ? '保存并重新出餐' : '重新出餐'}</button>
        : <Link className="link" to="/meals">核对要求并出餐 →</Link>}
    </div>}
  </div>
}
