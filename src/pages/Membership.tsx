import { StudioHeader } from '../components/StudioHeader'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppContext'

const common = ['今日餐单与基础出餐', '更换未确认餐次', '碎片运动库']
const FREE = [...common, '从今天起 3 天的饮食焦点与运动安排', '标准积分获取']
const VIP = [...common, '从今天起 7 天的饮食焦点与运动安排', '积分加倍（×2）']

export function Membership() {
  const { isMember, setMember, showToast } = useApp()
  const nav = useNavigate()

  return (
    <div className="page studio-page membership-page">
      <StudioHeader eyebrow={"GO FURTHER · 会员中心"} title="给坚持，多一点动力。" description={"选择适合你的行动计划。当前为本地演示，不会实际扣款。"} symbol="✦" />

      {isMember && (
        <div className="card ok-banner">
          <strong>你已是工位行动会员</strong>
          <p className="muted sm">已开启双倍积分，可查看七天的饮食焦点与运动安排</p>
        </div>
      )}

      <div className="compare">
        <div className="card plan">
          <h3>免费版</h3>
          <p className="price-line">¥0</p>
          <ul>
            {FREE.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <div className="card plan vip">
          <div className="vip-badge">推荐</div>
          <h3>会员</h3>
          <p className="price-line">
            ¥18<span>/月</span>
          </p>
          <ul>
            {VIP.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          {!isMember ? (
            <button
              type="button"
              className="btn primary block"
              onClick={() => {
                setMember(true)
                showToast('开通成功，积分加倍已开启')
              }}
            >
              立即开通（模拟）
            </button>
          ) : (
            <button type="button" className="btn ghost block" onClick={() => setMember(false)}>
              取消会员（演示）
            </button>
          )}
        </div>
      </div>

      <button type="button" className="btn ghost block" onClick={() => nav(-1)}>
        返回
      </button>
    </div>
  )
}
