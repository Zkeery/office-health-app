import { Link } from 'react-router-dom'
import { useApp } from '../store/AppContext'
import { mealLimit, mealMapLink } from '../data/mealSearch'
import type { MealItem, MealSlot } from '../types'
import { mealProfile, MEAL_LABEL } from '../data/meals'

export function MealCard({
  slot,
  meal,
  budget,
  confirmed,
  onSwap,
  onConfirm,
  showActions = true,
  blocked = false,
}: {
  slot: MealSlot
  meal: MealItem | null
  budget?: number
  confirmed?: boolean
  onSwap?: () => void
  onConfirm?: () => void
  showActions?: boolean
  blocked?: boolean
}) {
  const { todayMeals, profile: saved, chooseRestaurant } = useApp()
  const profile = mealProfile(saved, todayMeals)
  const choice = todayMeals?.restaurants?.[slot]
  const limit = todayMeals && mealLimit(todayMeals, slot, profile?.dailyBudget ?? 60)
  const mapLink = todayMeals && mealMapLink(todayMeals, slot)
  if (!meal) {
    return (
      <div className={`meal-card empty meal-${slot}`}>
        <div className="meal-slot">{MEAL_LABEL[slot]}</div>
        <p className="muted">暂无符合当前条件的推荐，请查看餐单提示</p>
      </div>
    )
  }
  return (
    <div id={`meal-${slot}`} className={`meal-card meal-${slot} ${confirmed ? 'confirmed' : ''}`}>
      <div className="meal-card-top">
        <span className="meal-slot">{MEAL_LABEL[slot]}</span>
        {confirmed && <span className="pill ok">已确认</span>}
        {meal.spicy ? <span className="pill warn">微辣</span> : <span className="pill ok">不辣</span>}
      </div>
      <h3 className="meal-name">{meal.name}</h3>
      <p className="meal-rest">{choice ? '示例菜品与参考价，非商家菜单' : meal.restaurant === '平价示例' ? '平价示例 · 非商家报价' : meal.restaurant + ' · 模拟餐厅'}</p>
      <div className="meal-meta">
        <span className="price">估算 ¥{meal.price}</span>
        {budget != null && <span className="budget-hint">预算 ¥{budget}</span>}
        <div className="tags">
          {meal.tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      </div>
      {choice && <div className="meal-choice">
        <strong>{confirmed ? '已选餐厅' : '备选餐厅'} · {choice.name}</strong>
        <div>{choice.address || '暂无门牌地址'}</div>
        <div>高德 MCP · {choice.cost === null ? '人均未知' : '人均约 ¥' + choice.cost} · 菜品和忌口请核实</div>
        {!confirmed && <button type="button" className="link" onClick={() => chooseRestaurant(slot, null)}>移除备选</button>}
      </div>}
      {showActions && (
        <div className="meal-actions">
          {mapLink && !confirmed && !blocked && <Link className="meal-find" to={mapLink}
            aria-label={`${choice ? '重新选店' : '找附近餐厅'} · ${meal.name}`}>{choice ? '重新选店' : '找附近餐厅'} · ¥{limit} 内 ↗</Link>}
          {onSwap && !confirmed && (
            <button type="button" className="btn ghost sm" onClick={onSwap}>
              换一餐
            </button>
          )}
          {onConfirm && !confirmed && (
            <button type="button" className="btn primary sm" onClick={onConfirm} disabled={blocked}>
              我已用餐
            </button>
          )}
        </div>
      )}
    </div>
  )
}
