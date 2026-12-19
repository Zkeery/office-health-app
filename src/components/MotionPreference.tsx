import type { ExercisePreference } from '../types'

export function MotionPreference({ value = '均衡', onChange }: {
  value?: ExercisePreference
  onChange: (value: ExercisePreference) => void
}) {
  return <label className="field">
    <span className="field-label">运动偏好（选填）</span>
    <select value={value} onChange={event => onChange(event.target.value as ExercisePreference)}>
      {['均衡', '拉伸放松', '轻活动', '力量'].map(label => <option key={label}>{label}</option>)}
    </select>
  </label>
}
