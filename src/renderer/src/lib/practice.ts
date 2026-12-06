// Paper trading in bar replay: every long/short box drawn there is an order. It fills when a revealed bar reaches the
// entry, is sized with the position calculator at that moment, and ends at its target, stop or end. Pure: the caller
// passes the revealed bars and books the returned lines.
import type { Alarm } from '../../../shared/alarms.ts'
import { boxOp, scanBox } from '../../../shared/boxAlarm.ts'
import { msg } from '../../../shared/i18n.ts'
import { exitMoney, ledger, type EntryCtx, type ExitReason, type Ledger, type LedgerTrade, type OpenRec, type PracticeLine } from '../../../shared/practice.ts'
import type { Candle, Timeframe } from '../../../shared/types.ts'
import type { PositionSetup } from './fx.ts'
import { floorTo, positionSize, type BoxDrawing } from './positionBox.ts'
import { barEnd, type ReplayTab } from './replay.ts'
import type { Drawing } from '../store/useStore.ts'

/** End and close of the latest revealed bar. */
export type Front = { time: number; close: number }
export type Sizing = { rate: number; factor: number; step: number; riskPct: number; fee: number; spread: number; currency: string }
/** Balance and free money (balance minus the open trades' stake), account currency. */
export type Money = { balance: number; free: number }
export type PracticeTrade = {
  id: string; symbol: string; tf: Timeframe; type: 'long' | 'short'
  state: 'waiting' | 'open' | 'closed' | 'cancelled'
  /** Bars starting before this never count. */
  checkedUntil: number
  /** Close of the last checked bar (for gaps over the entry). */
  lastClose: number
  entry: number; target: number; stop: number; until?: number
  /** The stop lies between the drawing price and the entry: crossed on the way to the entry, not counted in that bar. */
  near?: { stop?: true }
  sizing: Sizing
  /** Frozen at the fill (its stop is the original one). */
  fill?: OpenRec
  sold: number; outcome?: ExitReason
  /** Cancelled at the fill: the size came to 0 units. */
  zero?: true
  /** The chart around the entry, for the journal (kept while the entry stays). */
  ctx?: EntryCtx
  /** Sold completely by hand: the replay keeps checking it for the journal's "would have" line (memory only). */
  watch?: true
}
type Result = { trade: PracticeTrade; lines: PracticeLine[] }

/** Drawn this close to the entry (share of the stop distance), the order fills at once (armBox "reached"). */
export const NEAR_ENTRY = 0.1

export function placeOrder(box: BoxDrawing, symbol: string, tf: Timeframe, front: Front, sizing: Sizing, ctx?: EntryCtx): PracticeTrade {
  const [entry, target, stop] = box.points.map((p) => p.price)
  const near = stop > Math.min(front.close, entry) && stop < Math.max(front.close, entry)
  return {
    id: box.id, symbol, tf, type: box.type, state: 'waiting', checkedUntil: front.time, lastClose: front.close,
    entry, target, stop, until: box.alarmUntil, ...(near && { near: { stop: true } }), sizing, sold: 0, ...(ctx && { ctx })
  }
}

/** Half the spread (in %) makes each buy dearer and each sale cheaper. */
export const spreadPrice = (price: number, buy: boolean, spread: number): number =>
  buy ? price * (1 + spread / 200) : price * (1 - spread / 200)

const near = (close: number, entry: number, stop: number): boolean => Math.abs(close - entry) <= NEAR_ENTRY * Math.abs(entry - stop)
export const immediate = (t: PracticeTrade): boolean => near(t.lastClose, t.entry, t.stop)

/** A box placed (drawn or moved) as an order: filling at once at the front's close, its entry is that close. */
export function snapEntry(box: BoxDrawing, front: Front): BoxDrawing {
  const [e, t, s, r] = box.points
  if (!near(front.close, e.price, s.price)) return box
  return { ...box, points: [{ ...e, price: front.close }, t, s, { ...r, price: front.close }] }
}

/** A box drawn in replay, as it becomes an order: no end (it grows with the front), entry snapped (snapEntry). */
export function practiceBox(box: BoxDrawing, front: Front): BoxDrawing {
  const { alarmUntil: _, ...rest } = box
  return snapEntry(rest, front)
}

/** A practice box's end (if it has one) never lies before `time` (the front): right edge and end moved out to it. */
export function endNotBefore(box: BoxDrawing, time: number): BoxDrawing {
  if (box.alarmUntil === undefined || box.alarmUntil >= time) return box
  const [e, t, s, r] = box.points
  return { ...box, points: [e, t, s, { ...r, time }], alarmUntil: time }
}

/**
 * Fills the order at `raw` (before the spread), sized from the balance on the planned risk (box entry to stop, so a gap
 * fill next to the stop does not blow up the size) and capped by the free money; 0 units cancel it.
 */
export function fillTrade(t: PracticeTrade, raw: number, time: number, money: Money, now: number): Result {
  const { rate, factor, step, riskPct, fee, spread, currency } = t.sizing
  const price = spreadPrice(raw, t.type === 'long', spread)
  const size = positionSize({
    entry: t.entry / factor, target: t.target / factor, stop: t.stop / factor,
    account: money.balance, riskPct, fee, rate, step, cap: money.free
  })
  if (!(size.qty > 0)) return { trade: { ...t, state: 'cancelled', zero: true }, lines: [] }
  const fill: OpenRec = {
    id: t.id, symbol: t.symbol, tf: t.tf, type: t.type, time, price, qty: size.qty,
    stop: t.stop, target: t.target, fee, spread, rate, factor, currency, ...(t.ctx && { ctx: t.ctx })
  }
  return { trade: { ...t, state: 'open', fill }, lines: [{ v: 1, at: now, open: fill }] }
}

/** Sells (a long) or buys back (a short) up to `qty` of the rest at `raw` before the spread; the whole rest closes it. */
export function exitTrade(t: PracticeTrade, qty: number, raw: number, time: number, reason: ExitReason, now: number): Result {
  if (t.state !== 'open' || !t.fill || !(qty > 0)) return { trade: t, lines: [] }
  const rest = t.fill.qty - t.sold
  // Within half a step of the rest closes it: 0.01 − 0.001 leaves 0.009000000000000001.
  const all = qty >= rest - t.sizing.step / 2
  const q = all ? rest : qty
  const price = spreadPrice(raw, t.type === 'short', t.sizing.spread)
  const line: PracticeLine = { v: 1, at: now, exit: { id: t.id, time, price, qty: q, fee: t.sizing.fee, reason } }
  const trade: PracticeTrade = all ? { ...t, sold: t.fill.qty, state: 'closed', outcome: reason, ...(reason === 'manual' && { watch: true as const }) } : { ...t, sold: t.sold + q }
  return { trade, lines: [line] }
}

/** The target or stop reached in `bar` (the stop when both), with its fill price before the spread. */
function sideHit(t: PracticeTrade, bar: Candle, entryBar: boolean): { part: 'target' | 'stop'; raw: number } | null {
  const reached = (part: 'target' | 'stop'): number | null => {
    const price = part === 'stop' ? t.stop : t.target
    const op = boxOp(t.type, part)
    const a: Alarm = {
      id: `${t.id}:${part}`, symbol: t.symbol, op, price, createdAt: bar.time, checkedUntil: bar.time,
      box: { entry: t.entry, wait: false, entryAt: t.fill!.time }
    }
    if (!scanBox(a, [bar]).hit) return null
    // A bar opening beyond the line fills at its open.
    return (op === 'above' ? bar.open >= price : bar.open <= price) ? bar.open : price
  }
  // In the entry bar the order inside it is unknown: only the stop counts, and not even that when it is near.
  const stop = entryBar && t.near?.stop ? null : reached('stop')
  if (stop !== null) return { part: 'stop', raw: stop }
  const target = entryBar ? null : reached('target')
  return target !== null ? { part: 'target', raw: target } : null
}

/** Runs the newly revealed `bars` (of size `tf`) through the trade; bars starting before `checkedUntil` are skipped. */
export function advance(t: PracticeTrade, bars: Candle[], tf: Timeframe, zone: string | undefined, money: () => Money, now: number): Result {
  let trade = t
  const lines: PracticeLine[] = []
  const book = (r: Result) => { trade = r.trade; lines.push(...r.lines) }
  for (const bar of bars) {
    if (trade.state === 'closed' || trade.state === 'cancelled') break
    if (bar.time < trade.checkedUntil) continue
    // A bar wholly after the end (a closed market in between): the trade ended at `until`, before this bar.
    if (trade.until !== undefined && bar.time >= trade.until) {
      if (trade.state === 'open') book(exitTrade(trade, Infinity, trade.lastClose, trade.until, 'edge', now))
      else trade = { ...trade, state: 'cancelled' }
      break
    }
    const end = barEnd(bar.time, tf, zone)
    let entryBar = false
    if (trade.state === 'waiting') {
      const gap = (trade.lastClose - trade.entry) * (bar.open - trade.entry) < 0
      if (gap || (bar.low <= trade.entry && trade.entry <= bar.high)) {
        book(fillTrade(trade, gap ? bar.open : trade.entry, bar.time, money(), now))
        entryBar = true
      }
    }
    if (trade.state === 'open') {
      const hit = sideHit(trade, bar, entryBar)
      if (hit) book(exitTrade(trade, Infinity, hit.raw, bar.time, hit.part, now))
    }
    if (trade.until !== undefined && end >= trade.until) {
      if (trade.state === 'open') book(exitTrade(trade, Infinity, bar.close, bar.time, 'edge', now))
      else if (trade.state === 'waiting') trade = { ...trade, state: 'cancelled' }
    }
    trade = { ...trade, checkedUntil: end, lastClose: bar.close }
  }
  return { trade, lines }
}

/** A newly revealed `bar` through a hand-sold trade: books one `after` line (what target, stop or the end would have done) and stops watching. */
export function watchAfter(t: PracticeTrade, bar: Candle, tf: Timeframe, zone: string | undefined, now: number): Result {
  if (!t.watch) return { trade: t, lines: [] }
  if (bar.time < t.checkedUntil) {
    // Straddles the watch point: part lies after the sale, the order inside is unknown -> stop watching, no line.
    if (barEnd(bar.time, tf, zone) <= t.checkedUntil) return { trade: t, lines: [] }
    const { watch: _, ...rest } = t
    return { trade: rest, lines: [] }
  }
  const done = (would: 'target' | 'stop' | 'edge', time: number, price: number): Result => {
    const { watch: _, ...rest } = t
    return { trade: rest, lines: [{ v: 1, at: now, after: { id: t.id, would, time, price } }] }
  }
  if (t.until !== undefined && bar.time >= t.until) return done('edge', t.until, t.lastClose)
  const hit = sideHit(t, bar, false)
  if (hit) return done(hit.part, bar.time, hit.raw)
  const end = barEnd(bar.time, tf, zone)
  if (t.until !== undefined && end >= t.until) return done('edge', bar.time, bar.close)
  return { trade: { ...t, checkedUntil: end, lastClose: bar.close }, lines: [] }
}

/** Replay ended or box deleted: an open trade exits at the latest close, a waiting order lapses without a line. */
export function closeOut(t: PracticeTrade, front: Front, reason: 'replayEnd' | 'delete', now: number): Result {
  if (t.state === 'waiting') return { trade: { ...t, state: 'cancelled' }, lines: [] }
  return exitTrade(t, Infinity, front.close, front.time, reason, now)
}

/** Money bound in the open rest, account currency. */
export const stake = (t: PracticeTrade): number =>
  t.state === 'open' && t.fill ? ((t.fill.qty - t.sold) * t.fill.price) / t.fill.factor / t.fill.rate : 0

export const running = (t: PracticeTrade): boolean => t.state === 'waiting' || t.state === 'open'

/** What a waiting order would buy if it filled now (fillTrade's sizing at the entry): units, and the loss at its stop. */
export function orderPreview(t: PracticeTrade, money: Money): { qty: number; risk: number } {
  const { rate, factor, step, riskPct, fee } = t.sizing
  const size = positionSize({
    entry: t.entry / factor, target: t.target / factor, stop: t.stop / factor,
    account: money.balance, riskPct, fee, rate, step, cap: money.free
  })
  return { qty: size.qty, risk: 'atStop' in size ? size.atStop : 0 }
}

/** Balance from the bookings, free = balance minus the stake of the given open trades (all replay tabs). */
export function practiceMoney(lines: PracticeLine[], open: PracticeTrade[]): Money {
  const { balance } = ledger(lines)
  return { balance, free: open.reduce((m, t) => m - stake(t), balance) }
}

/** Looking at bars before the front (← in the replay): no trading until forward again. */
export const steppedBack = (r: ReplayTab): boolean => r.back === true

/** Stepped back, a box with a practice trade stays as it is: true when one of `ids` has a trade in this tab. */
export const lockedBack = (r: ReplayTab, ids: string[]): boolean => steppedBack(r) && r.trades.some((t) => ids.includes(t.id))

export type BoxPractice = { live?: PracticeTrade; booked?: LedgerTrade }
/** A box's trade in this tab and its booking; null: a plain drawing (neither). */
export function practiceOf(id: string, r: ReplayTab, booked: LedgerTrade[]): BoxPractice | null {
  const live = r.trades.find((t) => t.id === id)
  const b = booked.find((t) => t.open.id === id)
  return live || b ? { live, booked: b } : null
}

/**
 * Where the right edge of a practice box without an end is drawn (from the trade, not its stored edge): a running trade
 * at the front, growing with it, but at least to `minRunning` (the stored edge, so a box set at the front is not one
 * bar wide); a booked one at its last exit; a lapsed one where it was last checked. Never left of the entry (`entryTime`).
 */
export const boxReach = (p: BoxPractice, front: Front, entryTime: number, minRunning = -Infinity): number =>
  Math.max(entryTime, p.live && running(p.live) ? Math.max(front.time, minRunning) : (p.booked?.exits.at(-1)?.time ?? p.live?.checkedUntil ?? front.time))

/** Box `before` became `after` with another entry (price or time); a box added or removed moves no entry. */
export function entryMoved(before: Drawing | undefined, after: Drawing | undefined): boolean {
  if (!before || !after || !('points' in before) || !('points' in after)) return false
  const [a, b] = [before.points[0], after.points[0]]
  return a.price !== b.price || a.time !== b.time
}

/** The new list `after` moves the entry of a filled (open or closed) trade's box in `r`: refused on every path, undo too. */
export const movesFilledEntry = (r: ReplayTab, after: Drawing[]): boolean =>
  r.trades.some(
    (t) => (t.state === 'open' || t.state === 'closed') && entryMoved(r.drawings.find((d) => d.id === t.id), after.find((d) => d.id === t.id))
  )

/** Units of an open trade not yet sold (0 otherwise). */
export const openRest = (t: PracticeTrade | undefined): number => (t?.state === 'open' && t.fill ? t.fill.qty - t.sold : 0)

/**
 * Units to sell of the open rest `open`: `value` as units, % of the rest, or money in account currency at `price`
 * (`factor`, `rate` as in the sizing). Down to the step; at least the rest sells it all, nothing gives 0.
 */
export function partQty(open: number, value: number, unit: 'qty' | 'pct' | 'money', price: number, factor: number, rate: number, step: number): number {
  const raw = unit === 'qty' ? value : unit === 'pct' ? (open * value) / 100 : (value * rate * factor) / price
  if (!(raw > 0)) return 0
  // A hair over before rounding down: a typed 1.005 is 1004.999… thousandths in floats.
  const q = floorTo(raw + step * 1e-6, step)
  return q >= open ? open : q
}

/** A rest is left in the bookings (a float rest after several partial exits is none). */
export const hasLeft = (t: LedgerTrade): boolean => t.left > t.open.qty * 1e-9

/** Units a practice box shows: the open rest, the frozen fill once ended, what the bookings left of an aborted one; none before a fill. */
export function unitsOf(p: BoxPractice): number | undefined {
  if (p.live) return p.live.state === 'open' ? openRest(p.live) : p.live.fill?.qty
  return p.booked && (hasLeft(p.booked) ? p.booked.left : p.booked.open.qty)
}

/** The box look (renderBox states) of a practice trade: running/waiting as watching, ended at target or stop with that side, else grey. */
export function boxLook(state: PracticeTrade['state'] | 'aborted', outcome: ExitReason | undefined): 'running' | 'idle' | 'target' | 'stop' | 'expired' {
  if (state === 'open') return 'running'
  if (state === 'waiting') return 'idle'
  return state === 'closed' && (outcome === 'target' || outcome === 'stop') ? outcome : 'expired'
}

/** Filled (open or closed, or only booked): lines and place stay as they are (step 1). */
export const fixedBox = (p: BoxPractice | null): boolean => !!p && (p.live ? p.live.state === 'open' || p.live.state === 'closed' : true)

/** A filled box's grip that stays put: an open trade frees target (1), stop (2) and end (3); never the entry or the whole box. */
export const fixedGrip = (p: BoxPractice | null, handle: 'move' | number): boolean =>
  fixedBox(p) && !(p?.live?.state === 'open' && (handle === 1 || handle === 2 || handle === 3))

/** Balance and change in % since the last reset; before the first reset the calculator's account at +0 %. */
export function accountChange(l: Ledger, account: number | null): { balance: number; pct: number } {
  if (l.currency === null) return { balance: account ?? 0, pct: 0 }
  return { balance: l.balance, pct: l.start > 0 ? ((l.balance - l.start) / l.start) * 100 : 0 }
}

/**
 * A running trade whose box is gone (deleted, not undone): it stays as it was, so undo brings it back unchanged, and is
 * booked as deleted at the front it was deleted at once the next bar comes (reveal) or the replay ends (closeOutLines).
 */
export const deleted = (r: ReplayTab, t: PracticeTrade): boolean =>
  running(t) && !r.drawings.some((d) => d.id === t.id && (d.type === 'long' || d.type === 'short'))

/** A running trade that still has its box: what plays on (a deleted one only waits for its booking). */
export const live = (r: ReplayTab, t: PracticeTrade): boolean => running(t) && !deleted(r, t)

/** Tab `r` with its deleted trades booked at its front: the trades as they will be, and their exit lines (atFront). */
export function settleDeleted(r: ReplayTab, now: number): { trades: PracticeTrade[]; lines: PracticeLine[] } {
  const lines: PracticeLine[] = []
  const trades = r.trades.map((t) => {
    if (!deleted(r, t)) return t
    const res = closeOut(t, r.front, 'delete', now)
    lines.push(...res.lines.map(atFront))
    return res.trade
  })
  return { trades, lines }
}

/** Money as if every deleted trade of `tabs` were booked already: its money is free the moment its box goes. */
export function moneyAfterDeletes(lines: PracticeLine[], tabs: ReplayTab[], now: number): Money {
  const v = tabs.map((r) => settleDeleted(r, now))
  return practiceMoney([...lines, ...v.flatMap((x) => x.lines)], v.flatMap((x) => x.trades))
}

/**
 * Before a reset of the practice account: every tab's deleted trades booked first (their lines go before the reset
 * line, into the old account). null while a trade with its box still runs; `replay` the same object when nothing changed.
 */
export function resetPlan(
  replay: Record<string, ReplayTab>, now: number
): { replay: Record<string, ReplayTab>; lines: PracticeLine[] } | null {
  const settled = Object.entries(replay).map(([k, r]) => [k, r, settleDeleted(r, now)] as const)
  if (settled.some(([, , v]) => v.trades.some(running))) return null
  const lines = settled.flatMap(([, , v]) => v.lines)
  const same = (r: ReplayTab, trades: PracticeTrade[]) => trades.every((t, i) => t === r.trades[i])
  if (settled.every(([, r, v]) => same(r, v.trades))) return { replay, lines }
  return { replay: Object.fromEntries(settled.map(([k, r, v]) => [k, same(r, v.trades) ? r : { ...r, trades: v.trades }])), lines }
}

/** The replay ends: every open trade exits at the front's close (a deleted one as 'delete'); waiting orders lapse without a line. */
export const closeOutLines = (r: ReplayTab, now: number): PracticeLine[] =>
  r.trades.flatMap((t) => (t.state === 'open' ? closeOut(t, r.front, deleted(r, t) ? 'delete' : 'replayEnd', now).lines : []))

/** Undo can bring an open trade's end back before the front: its box goes through endNotBefore. The same tab if none moved. */
export function openEndsNotBefore(r: ReplayTab): ReplayTab {
  const drawings = r.drawings.map((d) =>
    (d.type === 'long' || d.type === 'short') && r.trades.some((t) => t.id === d.id && t.state === 'open')
      ? endNotBefore(d as BoxDrawing, r.front.time)
      : d
  )
  return drawings.every((d, i) => d === r.drawings[i]) ? r : { ...r, drawings }
}

/**
 * The trades after a change of the practice list (edit, delete, undo): a vanished box's trade stays untouched until the
 * next bar (`deleted`), so undo before it brings the very same order or trade back; a changed waiting box is a new order from the front;
 * an open box takes its target, stop and end from the drawing. Never a trade for a box that has none.
 */
export function reconcile(
  r: ReplayTab, money: () => Money, now: number, ctx?: () => EntryCtx | undefined
): { trades: PracticeTrade[]; lines: PracticeLine[] } {
  const lines: PracticeLine[] = []
  const trades = r.trades.flatMap((t): PracticeTrade[] => {
    if (!running(t)) return [t]
    const d = r.drawings.find((x) => x.id === t.id)
    const box = d && (d.type === 'long' || d.type === 'short') ? (d as BoxDrawing) : undefined
    if (!box) return [t]
    const [entry, target, stop] = box.points.map((p) => p.price)
    if (t.state === 'open')
      return [target === t.target && stop === t.stop && box.alarmUntil === t.until ? t : { ...t, target, stop, until: box.alarmUntil }]
    if (entry === t.entry && target === t.target && stop === t.stop && box.alarmUntil === t.until) return [t]
    const again = placeOrder(box, t.symbol, t.tf, r.front, t.sizing, entry !== t.entry ? ctx?.() : t.ctx)
    // Trading only at the front: stepped back, the moved order waits.
    if (!immediate(again) || steppedBack(r)) return [again]
    const res = fillTrade(again, again.lastClose, r.front.time, money(), now)
    lines.push(...res.lines)
    return [res.trade]
  })
  return { trades, lines }
}

/**
 * A revealed bar: past the front it moves the front, clears `back` and runs this tab's trades through it; the front bar
 * itself only clears `back` (forward again after ←). null: nothing changes. `money(pending, trades)`: balance and free
 * money with the lines booked so far in this call and this tab's trades as they stand.
 */
export function reveal(
  r: ReplayTab, bar: Candle, tf: Timeframe, money: (pending: PracticeLine[], trades: PracticeTrade[]) => Money, now: number
): { tab: ReplayTab; lines: PracticeLine[] } | null {
  const end = barEnd(bar.time, tf, r.timeZone)
  if (end < r.front.time || (end === r.front.time && !r.back)) return null
  const { back: _, ...tab } = r
  if (end === r.front.time) return { tab, lines: [] }
  // Deleted boxes first, at the old front (where they were deleted): never run through this bar.
  const { trades, lines: gone } = settleDeleted(r, now)
  const lines: PracticeLine[] = []
  trades.forEach((t, i) => {
    if (t.watch) {
      const res = watchAfter(t, bar, tf, r.timeZone, now)
      trades[i] = res.trade
      lines.push(...res.lines)
      return
    }
    if (!running(t)) return
    const res = advance(t, [bar], tf, r.timeZone, () => money([...gone, ...lines], trades), now)
    trades[i] = res.trade
    lines.push(...res.lines)
  })
  // Known from the new front on (the journal hides it in a replay whose front is still before that).
  return { tab: { ...tab, front: { time: end, close: bar.close }, trades }, lines: [...gone, ...lines.map((l) => ({ ...l, seen: end }))] }
}

/**
 * `seen` for a line booked at a front (filled at once, sold by hand, replay ended, box deleted): its open/exit time is
 * that front. reveal() stamps its own lines; reset lines need none.
 */
export const atFront = (l: PracticeLine): PracticeLine =>
  'open' in l ? { ...l, seen: l.open.time } : 'exit' in l ? { ...l, seen: l.exit.time } : l

/** The bar starts before the front and ends after it: with waiting/open trades it must not be revealed (larger size). */
export const straddles = (bar: Candle, front: number, tf: Timeframe, zone?: string): boolean =>
  bar.time < front && barEnd(bar.time, tf, zone) > front

/**
 * A replay load's `shown` bars: `keep` stay on the chart (with running trades cut before the first bar straddling the
 * front; the rest goes back ahead), `reveal` are the kept bars past the front, in order. An empty front (time 0, a date
 * start before the loaded bars) reveals the last bar only.
 */
export function loadReveal(shown: Candle[], front: number, tf: Timeframe, zone: string | undefined, running: boolean): { reveal: Candle[]; keep: number } {
  if (!front) return { reveal: shown.slice(-1), keep: shown.length }
  const cut = running ? shown.findIndex((b) => straddles(b, front, tf, zone)) : -1
  const keep = cut < 0 ? shown.length : cut
  return { reveal: shown.slice(0, keep).filter((b) => barEnd(b.time, tf, zone) > front), keep }
}

/**
 * Why a new box is no order (German key, show with t()), or null. `setup`: the position calculator's state (fx.ts
 * positionSetup), with its reason when blocked. `ledgerCurrency` null: no account yet.
 */
export function orderBlock(
  r: ReplayTab, loaded: boolean, setup: { kind: PositionSetup['kind']; reason?: 'unknown' | 'notTradable' }, ledgerCurrency: string | null, setupCurrency: string
): string | null {
  if (!loaded) return msg('Übungskonto nicht geladen')
  // No close yet: the replay started before the loaded bars.
  if (steppedBack(r) || !(r.front.close > 0)) return msg('Zum Handeln bis zur letzten Kerze vorgehen')
  if (setup.kind === 'off') return msg('Für Übungs-Trades Kontogröße im Positionsrechner eintragen')
  if (setup.kind === 'blocked') return setup.reason === 'notTradable' ? msg('Kein direkt kaufbarer Wert') : msg('Währung des Werts unbekannt')
  if (setup.kind === 'noRate') return msg('Umrechnungskurs fehlt – im Positionsrechner eintragen')
  if (ledgerCurrency !== null && ledgerCurrency !== setupCurrency) return msg('Kontowährung geändert – Übungskonto zurücksetzen')
  return null
}

/**
 * Result so far (booked, plus the open rest as selling it all at the front would book it, for display only) and state of one trade.
 * aborted: a rest is left in the bookings but the trade is not in memory (the app closed while it was open).
 * Callers skip boxes with neither a booking nor a trade (plain drawings); for them it says cancelled.
 */
export function tradeView(
  t: LedgerTrade | undefined, live: PracticeTrade | undefined, front: Front
): { result: number; r: number; state: PracticeTrade['state'] | 'aborted' } {
  const open = t?.open ?? live?.fill
  const rest = openRest(live)
  // The open rest as selling it all at the front would book it (exitTrade): closing side of the spread, one fee.
  const exit = open && { id: open.id, time: front.time, price: spreadPrice(front.close, open.type === 'short', open.spread), qty: rest, fee: open.fee, reason: 'manual' as const }
  const result = (t?.result ?? 0) + (exit && rest > 0 ? exitMoney(open, exit) : 0)
  const risk = open ? (open.qty * Math.abs(open.price - open.stop)) / open.factor / open.rate : 0
  const state = live?.state ?? (t && hasLeft(t) ? 'aborted' : t ? 'closed' : 'cancelled')
  return { result, r: risk > 0 ? result / risk : 0, state }
}
