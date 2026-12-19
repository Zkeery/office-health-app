import type { ReactNode } from 'react'

type Motif = 'day' | 'week' | 'food' | 'move'

function JournalArt({ motif }: { motif: Motif }) {
  return <svg aria-hidden="true" className="journal-art" viewBox="0 0 230 110" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="119" cy="90" rx="98" ry="10" fill="#e6ead9"/>
    <circle cx="142" cy="54" r="48" fill="#eff0de"/>
    <path d="M45 27v12m-6-6h12M201 12v8m-4-4h8" stroke="#d58448" strokeWidth="2.5"/>
    {motif === 'day' && <>
      <circle cx="130" cy="40" r="28" fill="#ef955b"/>
      <path d="M64 38h36m-24-7h11m-59 22h33m101-22h23" stroke="#a4b6a0" strokeWidth="3"/>
      <path d="M40 86Q87 27 132 62T210 86" fill="#b2c18c"/>
      <path d="M18 87Q50 55 96 72T174 90" fill="#718f60"/>
      <path d="M84 91q31-26 78-32t54 27q-34 11-132 5" fill="#41654b"/>
      <path d="M108 92q63-17 46-30 26 11-18 30" fill="#f7dda3"/>
      <path d="M176 67V37m0 15-10-10m10 19 10-12" stroke="#34543d" strokeWidth="4"/>
    </>}
    {motif === 'week' && <g transform="rotate(-6 116 55)">
      <rect x="71" y="22" width="110" height="72" rx="12" fill="#45654d"/>
      <rect x="60" y="17" width="110" height="72" rx="12" fill="#fffdf3" stroke="#69825d" strokeWidth="2"/>
      <path d="M61 39V28q0-10 11-10h87q10 0 10 10v11" fill="#e08353"/>
      <path d="M84 9v17m61-17v17" stroke="#36543d" strokeWidth="6"/>
      {[0,1,2,3,4,5,6,7].map(n => <rect key={n} x={75 + n%4*23} y={48 + Math.floor(n/4)*19} width="13" height="12" rx="3" fill={n===2?'#da6a3c':'#dce5cb'}/>)}
      <path d="M166 87q0-30 32-35-1 31-32 35" fill="#89a165"/>
    </g>}
    {motif === 'food' && <>
      <path d="M112 51L190 9m-70 44 74-32" stroke="#875130" strokeWidth="4"/>
      <circle cx="115" cy="48" r="25" fill="#fffdf1" stroke="#dddcc6" strokeWidth="2"/>
      <path d="M101 58Q56 60 61 21q39 3 40 37" fill="#52744c"/>
      <path d="M103 55Q68 48 98 10q23 16 5 45" fill="#98ad6c"/>
      <circle cx="145" cy="47" r="17" fill="#d9643e"/><circle cx="120" cy="46" r="11" fill="#f4b64f"/>
      <path d="M50 52h127q-6 40-63 40T50 52" fill="#375944"/>
      <path d="M50 54h128M93 93h42" stroke="#78905e" strokeWidth="7"/>
      <path d="M67 64q5 12 23 16" stroke="#adc696" strokeWidth="3"/>
    </>}
    {motif === 'move' && <>
      <path d="M18 63h38M35 52h35m-20-12h30" stroke="#9cae7f" strokeWidth="4"/>
      <g transform="rotate(-11 130 67)">
        <path d="M60 66l18-34q17 23 45-3l31 29 39 12q11 5 6 15H58z" fill="#527448"/>
        <path d="M60 65q17-13 40 14H59m77-33 20 16q-20 0-30 15H99z" fill="#97b67a"/>
        <path d="M58 76h138q10 0 5 10t-41 3H55z" fill="#f3c398" stroke="#bf693c" strokeWidth="2"/>
        <path d="M128 36l-14 9m22-2-14 9m21-2-14 9" stroke="#fff8dc" strokeWidth="4"/>
      </g>
    </>}
  </svg>
}

export function StudioHeader({ eyebrow, title, description, symbol, motif }: {
  eyebrow: ReactNode
  title: string
  description: ReactNode
  symbol?: string
  motif?: Motif
}) {
  return <header className="page-header studio-header">
    <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>
    {motif ? <JournalArt motif={motif} /> : <div className="studio-header-art" aria-hidden="true"><span>{symbol}</span><i /></div>}
  </header>
}
