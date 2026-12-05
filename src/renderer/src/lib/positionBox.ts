// Long/short position box: entry, target and stop as flat lines between a left and a right edge. The numbers it shows,
// where a new one goes, how its handles drag, and the position size from the account's risk.
import { atr } from './indicators.ts'
import { isArmed, type Alarm } from '../../../shared/alarms.ts'
import type { Candle } from '../../../shared/types.ts'
import type { Drawing, Point } from '../store/useStore.ts'

export type BoxDrawing = Extract<Drawing, { type: 'long' | 'short' }>

/** Bars a new box reaches to the right of its entry. */
export const BOX_BARS = 20
const ATR_PERIOD = 14

/**
 * Distances from the entry: target positive, stop negative (in % of the entry and per unit), and reward to risk. A
 * stop moved past the entry (an open practice trade) counts positive; reward to risk is then unbounded.
 */
export function boxNumbers(d: BoxDrawing): { targetPct: number; stopPct: number; targetAbs: number; stopAbs: number; ratio: number } {
  const [e, t, s] = d.points.map((p) => p.price)
  const targetAbs = Math.abs(t - e)
  const stopAbs = d.type === 'long' ? s - e : e - s
  return { targetPct: (targetAbs / e) * 100, stopPct: (stopAbs / e) * 100, targetAbs, stopAbs, ratio: stopAbs < 0 ? targetAbs / -stopAbs : Infinity }
}

/** A box at `entry`: stop 1 ATR(14), target 1.5 ATR away (2 % / 3 % with too few bars), alarms ending at its right edge. */
export function newBox(type: 'long' | 'short', id: string, entry: Point, candles: Candle[], rightTime: number): BoxDrawing {
  const a = candles.length > ATR_PERIOD ? atr(candles, ATR_PERIOD).at(-1)! : NaN
  const [risk, reward] = Number.isFinite(a) && a > 0 ? [a, 1.5 * a] : [0.02 * entry.price, 0.03 * entry.price]
  const dir = type === 'long' ? 1 : -1
  const at = (price: number) => ({ time: entry.time, price })
  return {
    id,
    type,
    points: [at(entry.price), at(entry.price + dir * reward), at(entry.price - dir * risk), { time: rightTime, price: entry.price }],
    alarmUntil: rightTime
  }
}

/**
 * "ohne Ende" clicked: the drawing with an end again, never before `soon` (now + BOX_BARS bars). A box ends at its right
 * edge, moved out to `soon` if it lies before; other drawings at the chart's visible right edge (`rightTime`).
 */
export function endAgain(d: Drawing, soon: number, rightTime: number): Drawing {
  if (d.type !== 'long' && d.type !== 'short') return { ...d, alarmUntil: Math.max(rightTime, soon) }
  const edge = d.points[3]
  return edge.time >= soon ? { ...d, alarmUntil: edge.time } : dragBox(d, 3, { time: soon, price: edge.price }, (x) => x, 0)
}

/**
 * What the box shows (`alarms`: this box's): the side that was reached, still watching, run out, or no alarms (then
 * the right edge tells whether it is over).
 */
export function boxState(alarms: Alarm[], d: BoxDrawing, now: number): 'running' | 'target' | 'stop' | 'expired' | 'idle' {
  const pair = alarms.filter((a) => a.line?.part === 'target' || a.line?.part === 'stop')
  const reached = pair.find((a) => a.triggeredAt !== undefined)
  if (reached) return reached.line!.part as 'target' | 'stop'
  if (pair.some(isArmed)) return 'running'
  if (pair.some((a) => a.expiredAt !== undefined)) return 'expired'
  return d.points[3].time < now ? 'expired' : 'idle'
}

/**
 * A box without alarms over the bars it spans (left edge up to its right edge): the first bar touching the entry
 * opens the trade, and the first bar reaching target or stop decides, the stop on a tie. In the entry bar only the
 * stop counts (the order inside it is unknown; as practice trades, lib/practice.ts). Null: no entry, no side reached,
 * or the box starts before the loaded bars.
 */
export function pastHit(d: BoxDrawing, bars: { time: number; high: number; low: number }[]): { side: 'target' | 'stop'; time: number } | null {
  const [e, t, s, r] = d.points
  if (!bars.length || bars[0].time > e.time) return null
  const up = d.type === 'long'
  // First bar at the left edge (bars are sorted by time).
  let lo = 0
  for (let hi = bars.length; lo < hi; ) {
    const mid = (lo + hi) >> 1
    if (bars[mid].time < e.time) lo = mid + 1
    else hi = mid
  }
  let open = false
  for (let i = lo; i < bars.length && bars[i].time < r.time; i++) {
    const b = bars[i]
    const entryBar = !open
    open ||= b.low <= e.price && e.price <= b.high
    if (!open) continue
    if (up ? b.low <= s.price : b.high >= s.price) return { side: 'stop', time: b.time }
    if (!entryBar && (up ? b.high >= t.price : b.low <= t.price)) return { side: 'target', time: b.time }
  }
  return null
}

/**
 * A handle dragged: 0 the whole box (time and price), 1 the target and 2 the stop (price, kept on their side of the
 * entry), 3 the right edge (time, kept right of the left edge; it is the alarms' end too). `freeStop`: the stop may
 * cross the entry (an open practice trade securing its gain).
 */
export function dragBox(o: BoxDrawing, handle: 0 | 1 | 2 | 3, cursor: Point, shiftTime: (t: number) => number, dPrice: number, freeStop = false): BoxDrawing {
  const [e, t, s, r] = o.points
  if (handle === 0) {
    // The alarm end is the right edge: it moves along (no end stays none).
    const points = o.points.map((p) => ({ time: shiftTime(p.time), price: p.price + dPrice }))
    return { ...o, points, ...(o.alarmUntil !== undefined && { alarmUntil: points[3].time }) }
  }
  if (handle === 3) {
    const time = Math.max(cursor.time, e.time + 1)
    return { ...o, points: [e, t, s, { ...r, time }], alarmUntil: time }
  }
  // Up is the target's side for a long and the stop's side for a short.
  const up = (handle === 1) === (o.type === 'long')
  const gap = Math.abs(e.price) * 1e-4
  const price = handle === 2 && freeStop ? cursor.price : up ? Math.max(cursor.price, e.price + gap) : Math.min(cursor.price, e.price - gap)
  const moved = { ...(handle === 1 ? t : s), price }
  return { ...o, points: handle === 1 ? [e, moved, s, r] : [e, t, moved, r] }
}

export interface SizeInput {
  entry: number
  target: number
  stop: number // prices in the price currency's main unit (already divided by the minor-unit factor)
  account: number
  riskPct: number
  fee: number // account currency, per order (counted twice: buy and sell)
  rate: number // price-currency units per 1 account unit
  step: number // 1 | 0.001 | 0.000001
  cap?: number // account currency: the most money the position may take (missing = account)
}

export type SizeResult =
  | { qty: 0; reason: 'tooSmall' | 'account' }
  | {
      qty: number
      capped: boolean
      stake: number
      stakeQuote: number
      atStop: number // loss at the stop, positive
      atTarget: number // gain at the target, negative if the fee outweighs it
      atStopPct: number
      atTargetPct: number
    }

// Always down, no epsilon: one unit too few beats a loss above the risk. Multiplying by 1/step avoids 0.30000000000000004.
export const floorTo = (x: number, step: number): number => (step >= 1 ? Math.floor(x / step) * step : Math.floor(x * (1 / step)) / (1 / step))

/** Units to trade so the loss at the stop (fees included) stays within the risk; never more than the account buys (no leverage). */
export function positionSize(i: SizeInput): SizeResult {
  const budget = (i.account * i.riskPct) / 100 - 2 * i.fee
  const perUnit = Math.abs(i.entry - i.stop)
  const cap = floorTo((((i.cap ?? i.account) - 2 * i.fee) * i.rate) / i.entry, i.step)
  const byRisk = budget > 0 && perUnit > 0 ? floorTo((budget * i.rate) / perUnit, i.step) : 0
  const qty = Math.min(byRisk, cap)
  if (!(qty > 0)) return { qty: 0, reason: cap === 0 && byRisk > 0 ? 'account' : 'tooSmall' }
  const atStop = (qty * perUnit) / i.rate + 2 * i.fee
  const atTarget = (qty * Math.abs(i.target - i.entry)) / i.rate - 2 * i.fee
  return {
    qty,
    capped: cap < byRisk,
    stake: (qty * i.entry) / i.rate,
    stakeQuote: qty * i.entry,
    atStop,
    atTarget,
    atStopPct: (atStop / i.account) * 100,
    atTargetPct: (atTarget / i.account) * 100
  }
}
