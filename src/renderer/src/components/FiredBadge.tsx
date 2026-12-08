import { unseenFired } from '../../../shared/alarms'
import { badgeText } from '../lib/alarmBadge'
import { IS_MOBILE } from '../lib/platform'
import { useStore } from '../store/useStore'

/** Alarm firings not yet seen on this device, all symbols (opening the alarm list ticks them off). */
export const useFiredCount = (): number => useStore((s) => unseenFired(s.alarms, s.alarmsSeen))

/**
 * The bell's badge for triggered alarms, top right of a `relative` button (PC top bar, phone header). Soft amber, so it
 * reads as "look here", not as "on" (calm purple) or "price falling" (red). The button's label says it in words.
 */
export default function FiredBadge({ n }: { n: number }) {
  if (n <= 0) return null
  const size = IS_MOBILE ? '-right-1.5 -top-1.5 h-[18px] min-w-[18px] text-[11px] leading-[18px]' : '-right-1.5 -top-1.5 h-4 min-w-4 text-[10px] leading-4'
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute ${size} rounded-full bg-[#2a2210] px-1 text-center font-bold text-[#fcd34d] shadow-[0_0_0_2px_var(--color-panel),inset_0_0_0_1px_rgba(245,158,11,0.55)]`}
    >
      {badgeText(n)}
    </span>
  )
}
