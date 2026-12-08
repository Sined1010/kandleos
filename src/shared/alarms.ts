// Price alarms: "tell me when AAPL reaches 230", or when it touches a drawn line (lineAlarm.ts). The same rule runs
// in the app and in the Android background check (android/.../AlarmCheck.java), so keep both in step. Times are in
// seconds.
import { linePrice, type Knot } from './lineAlarm.ts'
import { isObj, TIMEFRAMES, type Timeframe } from './types.ts'

export interface Alarm {
  id: string
  symbol: string
  /** Fires when a bar's high reaches `price` (above) or its low falls to it (below). */
  op: 'above' | 'below'
  /** Fixed alarms: the price. Line alarms: where the line was when armed (the line itself decides). */
  price: number
  createdAt: number
  triggeredAt?: number
  triggeredPrice?: number
  /** Bars before this time are already checked. */
  checkedUntil?: number
  /**
   * A line alarm: drawing list key (`<tabId>:<symbol>`), drawing id, which of its lines (lineParts) and the timeframe it
   * was armed on (the line runs on in its bars; lineAlarm.ts).
   */
  line?: { key: string; drawing: string; part: string; tf?: Timeframe }
  /** The line's end passed without a touch. */
  expiredAt?: number
  /**
   * Target or stop of a position box (boxAlarm.ts): its entry, whether the pair waits for it (the price was outside
   * stop–target when armed), when a bar first touched it, and whether this side lies between the arming price and the
   * entry (then the bar reaching the entry does not count for it: boxAlarm.ts).
   */
  box?: { entry: number; wait: boolean; entryAt?: number; near?: true }
  /** A box's target or stop switched off because the other side was reached first (that time). */
  cancelledAt?: number
}

/** Still waiting: neither reached, run out nor switched off by its box partner. */
export const isArmed = (a: Alarm): boolean => a.triggeredAt === undefined && a.expiredAt === undefined && a.cancelledAt === undefined

/** Whether a symbol has an alarm still waiting (the bell in the watchlist). */
/**
 * When a round armed at `now` starts. An alarm that ended (fired, switched off, ran out) gets a round after the old one
 * and after its end, even when the price clock stands still (a stale quote): the same `createdAt` would be the same round
 * to the sync and to the badge, and the bar that fired it could fire it again.
 */
export const nextRound = (a: Alarm, now: number): number =>
  isArmed(a) ? now : Math.max(now, a.createdAt + 1, Math.max(a.triggeredAt ?? 0, a.cancelledAt ?? 0, a.expiredAt ?? 0) + 1)
export const armedFor = (alarms: Alarm[], symbol: string): boolean => alarms.some((a) => a.symbol === symbol && isArmed(a))

/**
 * "Now" for alarms (seconds), on the exchange's clock: the latest quote's time when there is one. Alarm times are
 * compared with bar times, and a device clock may be off (the user's PC by about an hour). A closed market's last
 * quote can be a day old (a holiday): "now" is then at most STALE_SLACK before the device clock, so arming does not
 * take in the bars of the last session.
 */
export const alarmClock = (quoteTime: number | undefined, wall = Math.floor(Date.now() / 1000)): number =>
  quoteTime !== undefined && Number.isFinite(quoteTime) && quoteTime > 0 ? Math.max(Math.floor(quoteTime), wall - STALE_SLACK) : wall
/** How far a device clock may be ahead of the exchange (seconds); beyond it a quote counts as stale. */
const STALE_SLACK = 2 * 3600

/** The direction follows from where the price is now; at the current price there is nothing to wait for. */
export function newAlarm(symbol: string, price: number, current: number, now = Math.floor(Date.now() / 1000)): Alarm | 'at-price' {
  if (price === current) return 'at-price'
  return { id: crypto.randomUUID(), symbol, op: price > current ? 'above' : 'below', price, createdAt: now }
}

/** A line alarm, armed against where the line is now (`lineNow`); like newAlarm. */
export function newLineAlarm(symbol: string, line: NonNullable<Alarm['line']>, lineNow: number, current: number, now: number): Alarm | 'at-price' {
  const a = newAlarm(symbol, lineNow, current, now)
  return a === 'at-price' ? a : { ...a, line }
}

/**
 * A moved line starts watching anew, like re-arming: no old bars against the new line, and a line dragged across the
 * price does not fire at once. Alarms that already fired or ran out stay as they are.
 */
export function restartLine(a: Alarm, now: number, current: number, lineNow: number): Alarm {
  if (!isArmed(a)) return a
  const { checkedUntil: _, ...rest } = a
  const op = current === lineNow ? a.op : lineNow > current ? 'above' : 'below'
  return { ...rest, op, price: lineNow, createdAt: now }
}

/**
 * First bar since the last check that reached the alarm price; bars starting earlier do not count. A line alarm
 * compares each bar with the line at that bar's time (`knots`); without a table it never fires.
 */
export function hit(a: Alarm, bars: { time: number; high: number; low: number }[], knots?: Knot[]): { time: number; price: number } | null {
  if (!isArmed(a)) return null
  const from = a.checkedUntil ?? a.createdAt
  for (const b of bars) {
    if (b.time < from) continue
    const price = a.line ? (knots ? linePrice(knots, b.time) : null) : a.price
    if (price !== null && (a.op === 'above' ? b.high >= price : b.low <= price)) return { time: b.time, price }
  }
  return null
}

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const optTime = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v))

/** The alarm if it has every field it needs (from the other device or a backup), else null. */
export function checkAlarm(v: unknown): Alarm | null {
  if (!isObj(v) || !str(v.id) || !str(v.symbol) || typeof v.price !== 'number' || (v.op !== 'above' && v.op !== 'below') || typeof v.createdAt !== 'number') return null
  if (!optTime(v.triggeredAt) || !optTime(v.expiredAt) || !optTime(v.checkedUntil) || !optTime(v.cancelledAt)) return null
  if (v.box !== undefined && !(isObj(v.box) && typeof v.box.entry === 'number' && Number.isFinite(v.box.entry) && typeof v.box.wait === 'boolean' && optTime(v.box.entryAt) && (v.box.near === undefined || v.box.near === true)))
    return null
  // A line that cannot be read must not turn into a fixed-price alarm at the arming price.
  if (v.line !== undefined && !(isObj(v.line) && str(v.line.key) && str(v.line.drawing) && str(v.line.part))) return null
  const tf = isObj(v.line) ? v.line.tf : undefined
  if (tf !== undefined && !TIMEFRAMES.includes(tf as Timeframe)) return null
  // The drawing list of this symbol in some tab ("<tab>:<symbol>"), never an object property name like __proto__.
  if (v.line && !((v.line.key as string).length > v.symbol.length + 1 && (v.line.key as string).endsWith(':' + v.symbol))) return null
  return v as unknown as Alarm
}

/** Removes the line alarms of these drawings (all of the list `key` without ids). */
export const dropAlarmsOf = (alarms: Alarm[], key: string, drawingIds?: string[]): Alarm[] =>
  alarms.filter((a) => !(a.line?.key === key && (!drawingIds || drawingIds.includes(a.line.drawing))))

/** Removes the line alarms of every drawing in a chart tab. */
export const dropAlarmsOfTab = (alarms: Alarm[], tabId: string): Alarm[] => alarms.filter((a) => !a.line?.key.startsWith(tabId + ':'))

/**
 * Where the next check starts after looking at bars up to `newest` (the newest bar may still move, so it is
 * looked at again). Never moves back: bars from before the alarm was set (Friday's last bar, seen on Saturday)
 * must not count.
 */
export const checkedAfter = (a: Alarm, newest: number): number => Math.max(a.checkedUntil ?? a.createdAt, newest)

export interface NativeTrigger {
  id: string
  triggeredAt: number
  triggeredPrice: number
  checkedUntil: number
  /** Box alarms: when the background check saw the entry touched. */
  entryAt?: number
}

/** Takes in what the background check found; the earliest trigger wins, so applying it again changes nothing. */
/** Alarms still armed in `before` that come back reached in `after`: the other device saw the price first. */
export const reachedElsewhere = (before: Alarm[], after: Alarm[]): Alarm[] =>
  after.filter((a) => a.triggeredAt !== undefined && before.some((b) => b.id === a.id && isArmed(b)))

export function mergeTriggered(local: Alarm[], native: NativeTrigger[]): Alarm[] {
  return local.map((a) => {
    const n = native.find((x) => x.id === a.id)
    // A trigger from before the alarm was armed again belongs to the old round.
    if (!n || (a.triggeredAt === undefined && n.triggeredAt < (a.checkedUntil ?? a.createdAt))) return a
    const earlier = a.triggeredAt === undefined || n.triggeredAt < a.triggeredAt
    const entryAt = a.box && n.entryAt !== undefined ? Math.min(a.box.entryAt ?? Infinity, n.entryAt) : undefined
    return {
      ...a,
      ...(earlier ? { triggeredAt: n.triggeredAt, triggeredPrice: n.triggeredPrice } : {}),
      ...(entryAt !== undefined && { box: { ...a.box!, entryAt } }),
      checkedUntil: Math.max(a.checkedUntil ?? 0, n.checkedUntil)
    }
  })
}

/** How many alarms of a symbol are still waiting (the number on the top bar's bell); a box's target and stop count one each. */
export const armedCount = (alarms: Alarm[], symbol: string): number => alarms.filter((a) => a.symbol === symbol && isArmed(a)).length

/**
 * One firing of an alarm: its id and arming round (`createdAt`; re-arming, a moved line or a new box sets a new one, and
 * a round fires once). Not `triggeredAt`: sync keeps the earliest of both devices' (live price time vs. 5-minute bar), so
 * it can move after the firing was seen; and no clock, as a firing seen on the other device arrives later by sync.
 */
export const firedKey = (a: Alarm): string => `${a.id}@${a.createdAt}`
/** Every current firing, all symbols: what opening the alarm list marks as seen (deleted alarms drop out). */
export const seenFired = (alarms: Alarm[]): string[] => alarms.filter((a) => a.triggeredAt !== undefined).map(firedKey)
/** Firings not yet seen on this device (the bell's badge). */
export const unseenFired = (alarms: Alarm[], seen: readonly string[]): number =>
  alarms.filter((a) => a.triggeredAt !== undefined && !seen.includes(firedKey(a))).length
/** The stored list; a file from before it has none, and then every firing so far counts as seen. */
export const seenOnLoad = (v: unknown, alarms: Alarm[]): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : seenFired(alarms)
