import type { Candle } from '../../../shared/types.ts'
import type { EntryCtx } from '../../../shared/practice.ts'
import { currentPatterns, findPatterns } from '../../../shared/patterns.ts'
import { sma } from './indicators.ts'
import { probabilityAbove, trend } from '../../../shared/forecast.ts'

type Forecast = { times: number[]; steps: number[][]; baseTime: number }

/** Context of a practice trade at the moment its order is placed: candle patterns, shown forecast direction, trend. */
export function entryContext(bars: Candle[], forecast: Forecast | null, front: number): Omit<EntryCtx, 'round'> {
  const shown = bars.filter((b) => b.time < front)
  const out: Omit<EntryCtx, 'round'> = {}
  if (!shown.length) return out
  const close = shown[shown.length - 1].close

  const tail = shown.slice(-60)
  const last = tail.length - 1
  const ids = [...new Set(currentPatterns(findPatterns(tail, last), last).map((h) => h.id))]
  if (ids.length) out.patterns = ids

  if (forecast && forecast.baseTime < front && forecast.times.length && forecast.times[forecast.times.length - 1] > front) {
    // As the summary card: only a chance of a higher close outside 40–60 % is a direction (against the close now).
    const last = forecast.steps[forecast.steps.length - 1]
    const v = last ? trend(probabilityAbove(last, close)) : 'flat'
    if (v !== 'flat') out.fc = v
  }

  if (shown.length >= 50) {
    const avg = sma(shown.map((b) => b.close), 50).at(-1)!
    if (close > avg) out.trend = 'up'
    else if (close < avg) out.trend = 'down'
  }
  return out
}
