// Bar replay: cut the bars at a point in time, append the next forward section, and the per-tab state with its practice drawings.
import { futureTimes, wall } from '../../../shared/calendar.ts'
import { clusterOf, type ChartEvent } from '../../../shared/events.ts'
import { TF_MONTHS, TF_SECONDS, type Candle, type CandleProvider, type Timeframe } from '../../../shared/types.ts'
import type { Drawing } from '../store/useStore.ts'
import { drawingsKey } from './charts.ts'
import type { Front, PracticeTrade } from './practice.ts'
import type { ForecastOutcome, ReplayForecast } from './replayForecast.ts'

/** End of a bar: one size later; month-based bars end where the next period starts (`zone`: exchange zone). */
export function barEnd(time: number, tf: Timeframe, zone?: string): number {
  const months = TF_MONTHS[tf]
  return months ? futureTimes([time], TF_SECONDS[tf], 1, zone, months)[0] : time + TF_SECONDS[tf]
}

/** True if a bar ended after `start`: it was still running at the start, or came later. */
export const afterStart = (time: number, start: number, tf: Timeframe, zone?: string): boolean => barEnd(time, tf, zone) > start

/** The leading bars that ended by `limit`. One rule for the cut at the replay time, at a section's `before` and at now. */
export function finished(candles: Candle[], limit: number, tf: Timeframe, zone?: string): Candle[] {
  const open = candles.findIndex((c) => barEnd(c.time, tf, zone) > limit)
  return open < 0 ? candles : candles.slice(0, open)
}

/** How far past the last known bar the next forward section ends; Infinity = up to now. */
export function aheadSpan(tf: Timeframe, crypto: boolean): number {
  if (TF_MONTHS[tf]) return Infinity
  // 500 bars stay inside Binance's 1000; stocks need at least a long weekend so a closed market still brings bars.
  return crypto ? 500 * TF_SECONDS[tf] : Math.max(4 * 86400, 500 * TF_SECONDS[tf])
}

/** Latest time a replay may reach: stock feeds can be delayed (Alpaca free data 15 min, Xetra on Yahoo) and still change bars near now. */
export function presentEdge(now: number, tf: Timeframe, crypto: boolean): number {
  // Month sizes use TF_SECONDS too: it is only a margin.
  return crypto ? now : now - 15 * 60 - TF_SECONDS[tf] - 30 * 60
}

/** How long replay steps wait before indicators and the rest recompute: a recompute grows with the bars (measured: about 250 ms at 10,000). */
export const replayBundleMs = (bars: number): number => (bars > 4000 ? 1000 : 500)

/** `before` of the next forward section. `reach`: `before` of the last one (a closed market may bring nothing new). */
export function aheadBefore(last: number, reach: number, tf: Timeframe, crypto: boolean, now: number): number {
  return Math.min(now, Math.max(last, reach) + aheadSpan(tf, crypto))
}

/**
 * Finished bars of `section` after `last`; null when the section has bars but none at or before `last` (a gap).
 * `reach`: `before` of the last section; once past `last` everything up to it was seen, so a later first bar ends a closure.
 */
export function appendNewer(last: number, section: Candle[], limit: number, tf: Timeframe, zone?: string, reach = 0): Candle[] | null {
  // Holds because every source's section (stocks.ts, alpaca.ts: days; Binance: 1000 bars) is at least aheadSpan long,
  // so the next section starts at or before `reach`.
  if (section.length && section[0].time > last && reach <= last) return null
  return finished(section, limit, tf, zone).filter((c) => c.time > last)
}

/**
 * One tab's replay (memory only). `provider`, `currency`, `timeZone`: taken over from the live load. `front`: the latest
 * revealed bar, where practice trades run (lib/practice.ts); `back`: stepped back from it with ←.
 */
export interface ReplayTab {
  symbol: string
  time: number
  /** Replay time at the start. Results only for bars revealed after it (patterns). */
  start: number
  provider?: CandleProvider
  currency: string
  timeZone?: string
  drawings: Drawing[]
  front: Front
  trades: PracticeTrade[]
  /** Id of this replay run (its start time), to group its trades in the journal. */
  round: number
  back?: true
  /** Open AI forecasts of this tab, fed the revealed bars (lib/replayForecast.ts). */
  forecasts?: ReplayForecast[]
  /** Forecasts settled in this replay, for the pills. */
  fcDone?: ForecastOutcome[]
}
type Shown = { replay: Record<string, ReplayTab>; drawings: Record<string, Drawing[]>; activeTab: string; symbol: string }

/** The active tab's replay; none once the tab shows another symbol. */
export const replayOf = (s: Pick<Shown, 'replay' | 'activeTab' | 'symbol'>): ReplayTab | undefined => {
  const r = s.replay[s.activeTab]
  return r?.symbol === s.symbol ? r : undefined
}

/** The drawings the chart shows and the drawing commands change: in replay the practice list. */
export const shownDrawings = (s: Shown): Drawing[] | undefined => replayOf(s)?.drawings ?? s.drawings[drawingsKey(s)]

/** Undo stack of the shown list: `drawingsKey(s)`, in replay `drawingsKey(s) + ':replay'` (closeTab's prefix filter clears it). */
export const historyKey = (s: Pick<Shown, 'replay' | 'activeTab' | 'symbol'>): string => drawingsKey(s) + (replayOf(s) ? ':replay' : '')

/** Patch that stores `list` as the shown drawings; in replay it never carries `drawings`. */
export function withShown(s: Shown, list: Drawing[]): { replay: Record<string, ReplayTab> } | { drawings: Record<string, Drawing[]> } {
  const r = replayOf(s)
  return r ? { replay: { ...s.replay, [s.activeTab]: { ...r, drawings: list } } } : { drawings: { ...s.drawings, [drawingsKey(s)]: list } }
}

/** Whether an event was known at `until`: news by its time, dated events once their day is over (insider deals and clusters: the day they were published). */
export function knownBy(e: { date: string; time?: number; deal?: { published: string }; published?: string }, until: number, zone: string): boolean {
  // News at `until` itself falls into the next bar.
  if (e.time !== undefined) return e.time < until
  return (e.published ?? e.deal?.published ?? e.date) < wall(until, zone).date
}

/** The events known at `until`; a buy is drawn as in a cluster only once that cluster is known. */
export function knownEvents(events: ChartEvent[], until: number, zone: string): ChartEvent[] {
  const known = events.filter((e) => knownBy(e, until, zone))
  return known.map((e) => (e.inCluster && !clusterOf(e, known) ? { ...e, inCluster: false } : e))
}
