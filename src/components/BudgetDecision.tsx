import { budgetShortfall } from '../data/meals'

type BudgetDecisionProps = {
  budget: number
  minimum: number
  explanation: string
  onAccept: () => void
  onDecline: () => void
}

export function BudgetDecision({ budget, minimum, explanation, onAccept, onDecline }: BudgetDecisionProps) {
  return <section className="budget-decision" aria-labelledby="minimum-title">
    <h3 id="minimum-title">今天的三餐超出预算</h3>
    <p aria-live="polite">预算 ¥{budget}，最低估算 <strong>¥{minimum}</strong>，还差 ¥{budgetShortfall(minimum, budget)}。</p>
    <p className="hint">{explanation}</p>
    <button type="button" className="btn primary" onClick={onAccept}>接受 ¥{minimum} 并生成今日三餐</button>
    <button type="button" className="btn ghost" onClick={onDecline}>不接受，暂不生成</button>
  </section>
}
