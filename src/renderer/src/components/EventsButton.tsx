import { CalendarClock } from 'lucide-react'
import { useMemo } from 'react'
import { unseen } from '../../../shared/events'
import { t } from '../../../shared/i18n'
import { openEvents, useEventsData } from '../services/events'
import { useEventsUi } from '../store/eventsUi'
import { useStore } from '../store/useStore'

/** Ids of this symbol's important events the user has not seen. */
export function useUnseen(symbol: string): string[] {
  const on = useStore((s) => s.eventsOn)
  const seen = useStore((s) => s.eventsSeen[symbol])
  const loadedFor = useEventsData((s) => s.symbol)
  const events = useEventsData((s) => s.events)
  return useMemo(() => (on && loadedFor === symbol ? unseen(events, seen) : []), [on, loadedFor, symbol, events, seen])
}

/** Switches Events on (loads them, shows the markers, opens the tab) or off (no markers, no requests). */
export function toggleEvents(): void {
  const s = useStore.getState()
  if (!s.eventsOn) {
    s.setEventsOn(true)
    openEvents()
    return
  }
  s.setEventsOn(false)
  useEventsUi.setState({ side: 'watchlist', selected: null, hovered: null, jump: null })
}

/**
 * Top-bar button: switches Events on and off; a yellow number blinks while important events are unseen. On shows as
 * white text with a coloured icon, not the gradient: Events is often on for good, and a lasting gradient would shout.
 */
export default function EventsButton() {
  const symbol = useStore((s) => s.symbol)
  const on = useStore((s) => s.eventsOn)
  const count = useUnseen(symbol).length
  return (
    <button
      onClick={toggleEvents}
      aria-pressed={on}
      aria-label={count ? `${t('Events')} (${count})` : t('Events')}
      title={on ? t('Events ausschalten') : t('Events einschalten')}
      className={`flex items-center gap-1.5 rounded px-2 py-1 hover:bg-line ${on ? 'text-white' : 'text-muted hover:text-white'}`}
    >
      <CalendarClock size={15} className={on ? 'text-accent' : ''} />
      <span className="max-xl:hidden">{t('Events')}</span>
      {count > 0 && <span className="animate-pulse rounded bg-amber-500 px-1 text-[10px] font-bold text-black">{count}</span>}
    </button>
  )
}
