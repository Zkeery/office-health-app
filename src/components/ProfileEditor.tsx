import { MotionPreference } from './MotionPreference'
import { BudgetInput } from './BudgetInput'
import { useState } from 'react'
import { DIET_HELP, validBudget } from '../data/meals'
import { useApp } from '../store/AppContext'
import type { AgeBand, SitHours, TakeoutFreq } from '../types'

export function ProfileEditor({ onClose }: { onClose: () => void }) {
  const { profile, updateProfile } = useApp()
  const [draft, setDraft] = useState(profile!)
  return <form className="card form-grid" onSubmit={event => {
    event.preventDefault()
    if (!validBudget(draft.dailyBudget)) return
    updateProfile({ ...draft, dietaryNotes: draft.dietaryNotes.trim() })
    onClose()
  }}>
    <h2>编辑健康档案</h2>
    <label className="field">年龄段<select value={draft.ageBand} onChange={e => setDraft({ ...draft, ageBand: e.target.value as AgeBand })}>{['22-28','29-35','36-45','46-55'].map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="field">每日久坐时长<select value={draft.sitHours} onChange={e => setDraft({ ...draft, sitHours: e.target.value as SitHours })}>{['6-8','8-10','10+'].map(v => <option key={v}>{v}</option>)}</select></label>
    <MotionPreference value={draft.exercisePreference} onChange={exercisePreference => setDraft({ ...draft, exercisePreference })} />
    <label className="field">外卖频率<select value={draft.takeoutFreq} onChange={e => setDraft({ ...draft, takeoutFreq: e.target.value as TakeoutFreq })}>{['偶尔','每周3-4次','几乎每天'].map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="field">每日预算（元）<BudgetInput value={draft.dailyBudget} onChange={dailyBudget => setDraft({ ...draft, dailyBudget })} /></label>
    <label className="field">饮食要求<input type="text" value={draft.dietaryNotes} onChange={e => setDraft({ ...draft, dietaryNotes: e.target.value })} /></label>
    <p className="hint">{DIET_HELP}</p>
    <p className="hint">修改偏好只更新今天未完成的项目和之后的安排。已确认用餐、选店和完成记录都会保留。</p>
    <div className="row gap"><button className="btn primary" type="submit">保存并更新计划</button><button className="btn ghost" type="button" onClick={onClose}>取消</button></div>
  </form>
}
