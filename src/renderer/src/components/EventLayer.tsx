// The chart side of the Events list: insider markers at their bars, a temporary marker for the entry under the
// mouse or chosen, the hover box, a faint stripe for the reporting delay, clicks on markers and jumps to a bar.
import type { IChartApi, ISeriesApi, MouseEventParams, Time } from 'lightweight-charts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { timeZoneForSymbol } from '../../../shared/calendar'
import { candleDates, candleIndex, candleMarks, shortMoney, sinceChange } from '../../../shared/eventChart'
import { clusterOf, type ChartEvent } from '../../../shared/events'
import { locale, t } from '../../../shared/i18n'
import { TF_SECONDS, type Candle, type Timeframe } from '../../../shared/types'
import { mainPanePoint, onChartTap, TAP, type TapHandler } from '../lib/chartTap'
import { EventBadges, type Badge } from '../lib/eventBadges'
import { isEventBadge } from '../lib/patternHit'
import { knownEvents } from '../lib/replay'
import { IS_MOBILE } from '../lib/platform'
import { openEvents, useEventsData } from '../services/events'
import { useEventsUi } from '../store/eventsUi'
import { usePatternsUi } from '../store/patternsUi'
import { PATTERN_NAME } from '../../../shared/patterns'
import { useStore } from '../store/useStore'
import EventCard from '../../../mobile/EventCard'
import { EventStack } from './EventsPanel'

interface Props {
  chart: IChartApi
  series: ISeriesApi<'Candlestick'>
  data: Candle[]
  symbol: string
  timeframe: Timeframe
  timeZone?: string
  currency: string
  /** Replay time: only events known by then. */
  until?: number
}

const NO_EVENTS: ChartEvent[] = []
const GAP = 14
/** Phone: how far (px) a tap may miss a marked bar. */
const FINGER = 16

export default function EventLayer({ chart, series, data, symbol, timeframe, timeZone, currency, until }: Props) {
  const zone = timeZone ?? timeZoneForSymbol(symbol) ?? 'UTC'
  const loaded = useEventsData((s) => (s.symbol === symbol ? s.events : NO_EVENTS))
  // Before anything else: a later event would land on the last candle shown (candleIndex).
  const all = useMemo(() => (until === undefined ? loaded : knownEvents(loaded, until, zone)), [loaded, until, zone])
  const filters = useStore((s) => s.eventFilters)
  const patternSpan = usePatternsUi((s) => s.span)
  const patternNames = usePatternsUi((s) => s.current)
  const { hovered, selected, jump } = useEventsUi(useShallow((s) => ({ hovered: s.hovered, selected: s.selected, jump: s.jump })))
  const intraday = TF_SECONDS[timeframe] < 86400
  const events = useMemo(() => all.filter((e) => filters[e.group]), [all, filters])

  // Bar dates and the bar of each event: rebuilt when bars are added (or the chart reloads), not on every tick.
  const barsKey = `${data.length}|${data[0]?.time}|${data.at(-1)?.time}`
  const base = useMemo(() => {
    if (!all.length) return { times: [] as number[], dates: [] as string[], index: new Map<string, number>() }
    const times = data.map((c) => c.time)
    const dates = candleDates(times, zone)
    return { times, dates, index: new Map(all.map((e) => [e.id, candleIndex(dates, times, e, intraday)])) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barsKey, all, zone, intraday])
  const marks = useMemo(() => candleMarks(events, base.dates, base.times, intraday), [events, base, intraday])

  // Intraday: low and high of each day, one pass over the bars whenever bars are added (not on every tick).
  const days = useMemo(() => {
    const map = new Map<string, [number, number]>()
    if (!intraday || !all.length) return map
    data.forEach((b, j) => {
      const d = map.get(base.dates[j])
      map.set(base.dates[j], d ? [Math.min(d[0], b.low), Math.max(d[1], b.high)] : [b.low, b.high])
    })
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, intraday])

  // Tell the list which bars are loaded and how the price moved since each deal.
  const last = data.at(-1)?.close
  useEffect(() => {
    const loaded: Record<string, true> = {}
    const since: Record<string, number> = {}
    // The live bar only widens its day's range between rebuilds of the day map.
    const lastBar = data.at(-1)
    const lastDay = base.dates.at(-1)
    for (const e of all) {
      const i = base.index.get(e.id) ?? -1
      if (i < 0) continue
      loaded[e.id] = true
      if (e.kind !== 'insider' || last === undefined || e.deal?.currency !== currency) continue
      let [lo, hi] = intraday ? days.get(base.dates[i])! : [data[i].low, data[i].high]
      if (intraday && lastBar && base.dates[i] === lastDay) [lo, hi] = [Math.min(lo, lastBar.low), Math.max(hi, lastBar.high)]
      const v = sinceChange(e.deal.price, lo, hi, last)
      // Whole percents, as shown: the list then redraws when the shown number changes, not on every tick.
      if (v !== undefined) since[e.id] = Math.round(v * 100) / 100
    }
    const now = useEventsUi.getState()
    const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
      Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k])
    if (!same(loaded, now.loaded) || !same(since, now.since)) useEventsUi.setState({ loaded, since })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, days, all, currency, last, intraday])

  // Leaving a symbol forgets what was chosen there.
  useEffect(() => () => useEventsUi.setState({ selected: null, hovered: null, jump: null, since: {}, loaded: {} }), [symbol])

  // The entry under the mouse (or chosen) gets a temporary marker unless a permanent one already shows it.
  const focus = hovered ?? selected
  const focusIndex = focus ? (base.index.get(focus) ?? -1) : -1
  const tmp = focusIndex >= 0 && !marks.some((m) => m.ids.includes(focus!)) ? base.times[focusIndex] : undefined

  // Badges (marker design A, lib/eventBadges.ts), drawn by a primitive on the candle series.
  const badges = useRef<EventBadges | null>(null)
  // Re-attached when patterns are switched on: the later primitive draws on top, and badges belong above pattern pills.
  const patternsOn = useStore((s) => s.indicators.patterns.on)
  useEffect(() => {
    const p = new EventBadges()
    series.attachPrimitive(p)
    badges.current = p
    return () => {
      badges.current = null
      // The chart may already be removed when the tab closes; then there is nothing left to detach from.
      try {
        series.detachPrimitive(p)
      } catch {}
    }
  }, [series, patternsOn])
  const focused = tmp !== undefined ? all.find((e) => e.id === focus) : undefined
  useEffect(() => {
    const list: Badge[] = marks.map((m) => ({
      id: String(m.time),
      time: m.time,
      kind: m.side,
      text: IS_MOBILE ? '' : m.text,
      strong: m.big
    }))
    if (tmp !== undefined && focused) {
      const text =
        focused.kind === 'flow' ? t('Börsen')
        : focused.kind === 'filing' ? t('8-K')
        : focused.kind === 'news' ? t('News')
        : focused.kind === 'cluster' ? t('Cluster-Kauf')
        : focused.kind === 'transfer' ? t('Übertragung')
        : focused.deal?.volume !== undefined ? shortMoney(focused.deal.volume, focused.deal.currency) : ''
      list.push({ id: 'tmp', time: tmp, kind: 'note', text: IS_MOBILE ? '' : text, strong: false, temp: true })
    }
    badges.current?.set(list)
    // Where badges hang (buys below the bar, the rest above), so pattern labels can keep clear of them.
    const sides: Record<number, 'above' | 'below' | 'both'> = {}
    for (const b of list) {
      const side = b.kind === 'buy' ? 'below' : 'above'
      sides[b.time] = sides[b.time] && sides[b.time] !== side ? 'both' : side
    }
    useEventsUi.setState({ badgeSides: sides })
  }, [marks, tmp, focused, patternsOn])
  useEffect(() => () => useEventsUi.setState({ badgeSides: {} }), [])

  /** Events shown for a bar: those of its permanent marker, or the temporary one. */
  const eventsAt = (time: number): ChartEvent[] => {
    const mark = marks.find((m) => m.time === time)
    const ids = [...(mark?.ids ?? []), ...(tmp === time && focus && !mark?.ids.includes(focus) ? [focus] : [])]
    return ids.map((id) => all.find((e) => e.id === id)!).filter(Boolean)
  }
  const latest = useRef(eventsAt)
  latest.current = eventsAt
  const tmpTime = useRef(tmp)
  tmpTime.current = tmp
  /** The bar a pointer event is about: the badge under it (a badge is wider than its bar), else the bar itself. */
  const barOf = (p: MouseEventParams<Time>): number | undefined => {
    const id = p.hoveredObjectId
    if (id === 'tmp') return tmpTime.current
    return isEventBadge(id) ? Number(id) : (p.time as number | undefined)
  }
  const barOfRef = useRef(barOf)
  barOfRef.current = barOf
  const marksRef = useRef(marks)
  marksRef.current = marks

  // Hover box (PC): only over a badge itself, not anywhere in its bar's column.
  const [tip, setTip] = useState<{ x: number; y: number; time: number } | null>(null)
  useEffect(() => {
    if (IS_MOBILE) return
    const onMove = (p: MouseEventParams<Time>) => {
      const time = isEventBadge(p.hoveredObjectId) ? barOfRef.current(p) : undefined
      setTip(p.point && time !== undefined && latest.current(time).length ? { x: p.point.x, y: p.point.y, time } : null)
    }
    chart.subscribeCrosshairMove(onMove)
    return () => chart.unsubscribeCrosshairMove(onMove)
  }, [chart])
  const tipEvents = tip ? eventsAt(tip.time) : []

  // Phone: a tap anywhere in a bar's column (a badge is too small for a finger) chooses its first event and so
  // opens the card; a tap on a bar without events closes it.
  // A badge under the finger goes before a line alarm's clock or a line; the column rule only after them (chartTap).
  useEffect(() => {
    if (!IS_MOBILE) return
    const choose = (time: number | undefined) => {
      const id = time !== undefined && latest.current(time)[0]?.id
      if (id) useEventsUi.setState({ selected: id })
      return !!id
    }
    let badgeTook = false
    const onBadge: TapHandler = (p, taken) => {
      const pt = mainPanePoint(p)
      const id = !taken && pt ? badges.current?.hitTest(pt.x, pt.y)?.externalId : undefined
      badgeTook = id !== undefined && choose(id === 'tmp' ? tmpTime.current : Number(id))
      return badgeTook
    }
    const onColumn: TapHandler = (p, taken) => {
      // The badge handler of this same tap opened the card: leave it open.
      if (badgeTook) return (badgeTook = false)
      let time = taken ? undefined : barOfRef.current(p)
      // Zoomed out a bar is a few pixels wide: a finger near a marked bar means that bar.
      if (!taken && (time === undefined || !latest.current(time).length) && p.point) {
        const near = marksRef.current
          .map((m) => ({ m, d: Math.abs((chart.timeScale().timeToCoordinate(m.time as Time) ?? -1e9) - p.point!.x) }))
          .filter((n) => n.d <= FINGER)
          .sort((a, b) => a.d - b.d)[0]
        if (near) time = near.m.time
      }
      if (choose(time)) return true
      useEventsUi.setState({ selected: null })
      return false
    }
    const offBadge = onChartTap(chart, TAP.EVENT_BADGE, onBadge)
    const offColumn = onChartTap(chart, TAP.EVENT_COLUMN, onColumn)
    return () => {
      offBadge()
      offColumn()
    }
  }, [chart])

  // Click on a marker (PC: the marker itself) opens the list at its first entry.
  useEffect(() => {
    if (IS_MOBILE) return
    const onClick = (p: MouseEventParams<Time>) => {
      if (!isEventBadge(p.hoveredObjectId)) return
      const first = latest.current(barOfRef.current(p)!)[0]
      if (!first) return
      openEvents()
      useEventsUi.setState({ selected: (clusterOf(first, useEventsData.getState().events) ?? first).id })
    }
    chart.subscribeClick(onClick)
    return () => chart.unsubscribeClick(onClick)
  }, [chart])

  // Jump: keep the visible width and centre the event's bar; wait for the bar when it is not loaded yet.
  useEffect(() => {
    if (!jump) return
    const i = base.index.get(jump.id) ?? -1
    if (i < 0) return
    const ts = chart.timeScale()
    // The bar's place on the time scale, which other series' times can shift against its place in the candles.
    const at = ts.timeToIndex(base.times[i] as Time, false)
    if (at === null) return
    const r = ts.getVisibleLogicalRange()
    const w = r ? r.to - r.from : 120
    ts.setVisibleLogicalRange({ from: at - w / 2, to: at + w / 2 })
    useEventsUi.setState({ jump: null })
  }, [jump, base, chart])

  // Stripe from the deal's bar to the bar of the day it became public.
  const chosen = selected ? all.find((e) => e.id === selected) : undefined
  const stripeEvent = tipEvents.find((e) => e.deal) ?? (chosen?.deal ? chosen : undefined)
  const from = stripeEvent ? (base.index.get(stripeEvent.id) ?? -1) : -1
  const to = stripeEvent?.deal ? candleIndex(base.dates, base.times, { date: stripeEvent.deal.published }, intraday) : -1
  const wanted = from >= 0 && to > from
  // Follows scrolling and zooming only while there is a stripe to move.
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!wanted) return
    const ts = chart.timeScale()
    const again = () => redraw((n) => n + 1)
    ts.subscribeVisibleLogicalRangeChange(again)
    ts.subscribeSizeChange(again)
    return () => {
      ts.unsubscribeVisibleLogicalRangeChange(again)
      ts.unsubscribeSizeChange(again)
    }
  }, [chart, wanted])
  let stripe: { left: number; width: number } | null = null
  if (wanted) {
    const ts = chart.timeScale()
    const a = from >= 0 ? ts.timeToCoordinate(base.times[from] as Time) : null
    const b = to > from ? ts.timeToCoordinate(base.times[to] as Time) : null
    if (a !== null && b !== null) stripe = { left: a, width: b - a }
  }

  const width = chart.timeScale().width()
  const height = chart.paneSize(0).height
  // The box grows with its entries, so it is placed by its measured size: beside the mouse, flipped and then pushed
  // back inside the chart where it would run over an edge.
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 280, h: 160 })
  useLayoutEffect(() => {
    const b = boxRef.current
    if (b && (b.offsetWidth !== box.w || b.offsetHeight !== box.h)) setBox({ w: b.offsetWidth, h: b.offsetHeight })
  })
  const boxLeft = tip ? (tip.x + GAP + box.w > width ? Math.max(0, tip.x - GAP - box.w) : tip.x + GAP) : 0
  const boxTop = tip ? Math.max(0, Math.min(tip.y + GAP + box.h > height ? tip.y - GAP - box.h : tip.y + GAP, height - box.h)) : 0
  // The bar's own calendar day (exchange zone, as the markers use it), not the UTC day of its stamp.
  const dayOf = (date: string | undefined) => (date ? new Date(date + 'T12:00:00Z').toLocaleDateString(locale(), { dateStyle: 'medium', timeZone: 'UTC' }) : '')
  const day = tip ? dayOf(base.dates[base.times.indexOf(tip.time)]) : ''
  // Phone: the chosen entry (tapped bar or list) shows its bar's events in a card at the bottom of the chart.
  const selectedIndex = selected ? (base.index.get(selected) ?? -1) : -1
  const cardEvents = IS_MOBILE && selectedIndex >= 0 ? eventsAt(base.times[selectedIndex]) : []
  const cardTime = selectedIndex >= 0 ? base.times[selectedIndex] : -1
  return (
    <>
      {stripe && <div className="pointer-events-none absolute inset-y-0 bg-white/5" style={{ left: stripe.left, width: stripe.width }} />}
      {tip && tipEvents.length > 0 && (
        <div
          ref={boxRef}
          className="pointer-events-none absolute z-40 w-max max-w-[280px] space-y-1.5 rounded-lg border border-line bg-panel/95 px-2.5 py-2 text-xs shadow-2xl shadow-black/50 backdrop-blur"
          style={{ left: boxLeft, top: boxTop }}
        >
          <EventStack events={tipEvents} day={day} />
        </div>
      )}
      {cardEvents.length > 0 && (
        <EventCard
          events={cardEvents}
          day={dayOf(base.dates[selectedIndex])}
          bottom={chart.timeScale().height() + 8}
          right={chart.priceScale('right').width() + 8}
          onAll={() => window.dispatchEvent(new Event('kandleos:events'))}
          onClose={() => useEventsUi.setState({ selected: null })}
          also={
            patternSpan && cardTime >= patternSpan.from && cardTime <= patternSpan.to
              ? {
                  label: patternNames.map((id) => PATTERN_NAME[id]).join(' · '),
                  onOpen: () => {
                    useEventsUi.setState({ selected: null })
                    usePatternsUi.setState({ open: { time: patternSpan.to, pinned: true } })
                  }
                }
              : undefined
          }
        />
      )}
    </>
  )
}
