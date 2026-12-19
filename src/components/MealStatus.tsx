import { mealEstimate } from '../data/mealSearch'
import { Link } from 'react-router-dom'
import { planIssues, SLOTS } from '../data/meals'
import { useApp } from '../store/AppContext'

export function MealStatus({ compact = false }: { compact?: boolean }) {
  const { todayMeals, profile } = useApp()
  const issues = planIssues(todayMeals, profile?.dailyBudget ?? 60, profile?.dietaryNotes ?? '')
  const chosen = todayMeals && SLOTS.filter(slot => todayMeals.restaurants?.[slot])
  const estimate = todayMeals ? Number(SLOTS.reduce((sum, slot) => sum + mealEstimate(todayMeals, slot), 0).toFixed(2)) : 0
  const overBudget = estimate > (profile?.dailyBudget ?? 60)
  return <div className="summary-box meal-summary" aria-live="polite">
    {compact ? <p className="meal-brief">预计 <strong>¥{estimate}</strong>　每日预算 ¥{profile?.dailyBudget ?? 60}</p> : <div className="meal-stats"><div><span>餐单预计</span><strong>¥{estimate}</strong></div><div><span>每日预算</span><strong>¥{profile?.dailyBudget ?? 60}</strong></div><div><span>用餐记录</span><strong>{SLOTS.filter(s => todayMeals?.confirmed[s]).length}<small> / 3 餐</small></strong></div></div>}
    {chosen && chosen.length > 0 && <p className={overBudget ? 'err' : 'hint'}>
      已选 {chosen.length} 餐 · 有高德人均价时按人均估算，其余按示例菜价。{overBudget && '已超出日预算，请核对。'}
    </p>}
    {!compact && <p className="hint">按已保存的预算和偏好找店。人均仅供参考，请向商家核实菜品和忌口。</p>}
    {issues.map(issue => <p className="err" key={issue}>{issue}</p>)}
    {issues.length > 0 && <p><Link className="link" to="/me">编辑预算与饮食档案 →</Link> · <Link className="link" to="/meals">重新出餐 →</Link></p>}
  </div>
}
