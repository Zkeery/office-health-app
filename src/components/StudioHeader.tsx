import type { ReactNode } from 'react'

export function StudioHeader({ eyebrow, title, description, sunrise }: {
  eyebrow?: ReactNode
  title: string
  description?: ReactNode
  sunrise?: boolean
}) {
  return <header className="page-header studio-header">
    <div>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {description && <p className="muted">{description}</p>}
    </div>
    {sunrise && <svg aria-hidden="true" className="journal-art" viewBox="0 0 230 110" fill="none" strokeLinecap="round">
      <circle cx="130" cy="43" r="28" fill="#f5c7aa"/>
      <path d="M64 38h36m-24-7h11m-59 22h33m101-22h23" stroke="#c4b3e9" strokeWidth="3"/>
      <path d="M40 86Q87 27 132 62T210 86" fill="#cdc0e9"/>
      <path d="M18 87Q50 55 96 72T174 90" fill="#ab94d8"/>
      <path d="M84 91q31-26 78-32t54 27q-34 11-132 5" fill="#846bbd"/>
      <path d="M108 92q63-17 46-30 26 11-18 30" fill="#f4ecfc"/>
    </svg>}
  </header>
}
