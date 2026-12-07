import { useMemo } from 'react'
import { unseen } from '../../../shared/events'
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

/** PC switch at the top of the Events tab: like toggleEvents, but switching off keeps the tab open. */
export function switchEvents(on: boolean): void {
  if (on) {
    if (!useStore.getState().eventsOn) toggleEvents()
    return
  }
  useStore.getState().setEventsOn(false)
  useEventsUi.setState({ selected: null, hovered: null, jump: null })
}
