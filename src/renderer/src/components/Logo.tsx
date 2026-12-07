import { useId } from 'react'

/** The app icon (a "K" of three candlesticks on the indigo-to-cyan gradient) next to the name; `small` for the chart picture's footer. */
export default function Logo({ small = false }: { small?: boolean }) {
  const gradient = useId()
  return (
    <span className="flex items-center gap-2" role="img" aria-label="KandleOS">
      <svg viewBox="0 0 512 512" className={small ? 'h-4 w-4 shrink-0' : 'h-6 w-6 shrink-0 drop-shadow-[0_0_6px_rgba(99,102,241,0.45)]'} aria-hidden>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4338ca" />
            <stop offset="1" stopColor="#06b6d4" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="116" fill={`url(#${gradient})`} />
        <g strokeLinecap="round">
          <line x1="169" y1="92" x2="169" y2="420" stroke="#fff" strokeWidth="20" />
          <rect x="136" y="148" width="66" height="216" rx="16" fill="#fff" />
          <line x1="199" y1="252" x2="369" y2="84" stroke="#fff" strokeWidth="20" />
          <rect x="244" y="113" width="62" height="128" rx="14" fill="#fff" transform="rotate(45.6 275 177)" />
          <line x1="199" y1="262" x2="369" y2="428" stroke="#fff" strokeWidth="20" />
          <rect x="246" y="283" width="62" height="112" rx="14" fill="#fff" transform="rotate(-45.7 277 339)" />
        </g>
      </svg>
      <span className={small ? 'text-xs font-semibold tracking-tight text-white' : 'text-[15px] font-semibold tracking-tight whitespace-nowrap text-white in-data-compact:hidden'}>
        Kandle<span className="text-brand">OS</span>
      </span>
    </span>
  )
}
