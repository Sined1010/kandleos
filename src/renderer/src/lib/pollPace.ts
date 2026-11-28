import { stockRoute, type StockSource } from '../../../shared/types.ts'

/**
 * Yahoo is asked once per value and round: one value a second on average at most, so 100 values come every 100 s
 * instead of every 15 s (400 requests a minute drew "too many requests").
 * shortcut: a guess, Yahoo publishes no limit; lower it if 429s still come (data/http.ts pauses them meanwhile).
 */
const YAHOO_MS_PER_VALUE = 1_000

/** The poll groups for a list of stocks: Alpaca's at the given pace, Yahoo's at least one second per value. */
export function pollGroups(list: string[], ms: number, source: StockSource | null, yahooExtra: boolean): { list: string[]; ms: number }[] {
  const alpaca = list.filter((s) => stockRoute(source, yahooExtra, s) === 'alpaca')
  const yahoo = list.filter((s) => stockRoute(source, yahooExtra, s) === 'yahoo')
  return [
    ...(alpaca.length ? [{ list: alpaca, ms }] : []),
    ...(yahoo.length ? [{ list: yahoo, ms: Math.max(ms, yahoo.length * YAHOO_MS_PER_VALUE) }] : [])
  ]
}
