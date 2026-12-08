// Paper trading: booking lines (reset / open / exit / after / forecast) kept in a JSONL file by main, and the ledger derived from them.
// Pure functions; the file layer does the JSON.parse and the appending.
import { PATTERN_LEN, type PatternId } from './patterns.ts'
import { SYMBOL_RE, TF_SECONDS, type Timeframe } from './types.ts'

export const PRACTICE_FORMAT = 1

export type ExitReason = 'target' | 'stop' | 'edge' | 'manual' | 'replayEnd' | 'delete'
export type ResetRec = { id: string; start: number; currency: string }
/** Entry context stored with an open line: the replay round and what the chart showed at the entry. */
export type EntryCtx = { round: number; patterns?: PatternId[]; fc?: 'up' | 'down'; trend?: 'up' | 'down' }
/**
 * price: fill price including the spread, in chart units. rate: price-currency units per 1 account-currency unit.
 * time (s): the start of the revealed bar it filled in, or the front's time (end of the latest bar) for an immediate fill.
 */
export type OpenRec = {
  id: string; symbol: string; tf: Timeframe; type: 'long' | 'short'; time: number; price: number
  qty: number; stop: number; target: number; fee: number; spread: number; rate: number; factor: number; currency: string; ctx?: EntryCtx
}
/** time (s): the start of the bar for target, stop and an end inside a bar; the box end for an end reached between bars (edge); the front's time (end of the latest bar) for manual, replayEnd and delete. */
export type ExitRec = { id: string; time: number; price: number; qty: number; fee: number; reason: ExitReason }
/**
 * "Would have reached" record written after a trade ended another way. would: target, stop or edge (box end).
 * time (s): the start of the bar in which target/stop was reached or the end fell inside; the box end for a bar wholly
 * after the end (edge). price (> 0): fill price before the spread.
 */
export type AfterRec = { id: string; would: 'target' | 'stop' | 'edge'; time: number; price: number }
/**
 * at: wall clock (ms) of the booking. seen (s): the replay front (end of the latest revealed bar) when it was booked,
 * i.e. from when on the replay knew it; missing on lines from before this field.
 */
/** A replay forecast settled after n revealed bars. time (s): start of the n-th bar after the base; err/naive: mean
 *  absolute deviation as a share of the close; in80: share of real closes inside the shown 80 % band (0…1);
 *  up: chance of a higher close the forecast gave (0…1), missing on lines from before it was stored. */
export type ForecastRec = {
  id: string; symbol: string; tf: Timeframe; round: number; baseTime: number; time: number; n: number
  dir: boolean; err: number; naive: number; in80: number; up?: number
}
export type PracticeLine = { v: 1; at: number; seen?: number } & ({ reset: ResetRec } | { open: OpenRec } | { exit: ExitRec } | { after: AfterRec } | { forecast: ForecastRec })

const REASONS: readonly string[] = ['target', 'stop', 'edge', 'manual', 'replayEnd', 'delete']
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const pos = (v: unknown): v is number => num(v) && v > 0
const nonNeg = (v: unknown): v is number => num(v) && v >= 0
const str = (v: unknown): v is string => typeof v === 'string' && v !== ''
// Both reach the journal CSV as text: a ticker or a currency code, never a spreadsheet formula.
const sym = (v: unknown): v is string => typeof v === 'string' && SYMBOL_RE.test(v)
const cur = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v)

function parseReset(r: unknown): ResetRec | null {
  if (!isObj(r) || !str(r.id) || !nonNeg(r.start) || !cur(r.currency)) return null
  return { id: r.id, start: r.start, currency: r.currency }
}

const isPattern = (p: unknown): p is PatternId => typeof p === 'string' && Object.hasOwn(PATTERN_LEN, p)
const dir = (v: unknown): v is 'up' | 'down' => v === 'up' || v === 'down'

/** A broken ctx becomes undefined; the open line itself is never dropped for it. */
function parseCtx(v: unknown): EntryCtx | undefined {
  if (!isObj(v) || !nonNeg(v.round)) return undefined
  const ctx: EntryCtx = { round: v.round }
  const patterns = Array.isArray(v.patterns) ? v.patterns.filter(isPattern) : []
  if (patterns.length) ctx.patterns = patterns
  if (dir(v.fc)) ctx.fc = v.fc
  if (dir(v.trend)) ctx.trend = v.trend
  return ctx
}

function parseOpen(r: unknown): OpenRec | null {
  if (!isObj(r) || !str(r.id) || !sym(r.symbol) || !cur(r.currency)) return null
  if (typeof r.tf !== 'string' || !Object.hasOwn(TF_SECONDS, r.tf)) return null
  if (r.type !== 'long' && r.type !== 'short') return null
  if (!num(r.time) || !pos(r.price) || !pos(r.qty) || !num(r.stop) || !num(r.target)) return null
  if (!nonNeg(r.fee) || !nonNeg(r.spread) || !pos(r.rate) || !pos(r.factor)) return null
  const ctx = parseCtx(r.ctx)
  return {
    id: r.id, symbol: r.symbol, tf: r.tf as Timeframe, type: r.type, time: r.time, price: r.price, qty: r.qty,
    stop: r.stop, target: r.target, fee: r.fee, spread: r.spread, rate: r.rate, factor: r.factor, currency: r.currency,
    ...(ctx && { ctx }),
  }
}

function parseExit(r: unknown): ExitRec | null {
  if (!isObj(r) || !str(r.id) || !num(r.time) || !pos(r.price) || !pos(r.qty) || !nonNeg(r.fee)) return null
  if (typeof r.reason !== 'string' || !REASONS.includes(r.reason)) return null
  return { id: r.id, time: r.time, price: r.price, qty: r.qty, fee: r.fee, reason: r.reason as ExitReason }
}

function parseAfter(r: unknown): AfterRec | null {
  if (!isObj(r) || !str(r.id) || !num(r.time) || !pos(r.price)) return null
  if (r.would !== 'target' && r.would !== 'stop' && r.would !== 'edge') return null
  return { id: r.id, would: r.would, time: r.time, price: r.price }
}

function parseForecast(r: unknown): ForecastRec | null {
  if (!isObj(r) || !str(r.id) || !str(r.symbol) || typeof r.tf !== 'string' || !Object.hasOwn(TF_SECONDS, r.tf)) return null
  if (!nonNeg(r.round) || !num(r.baseTime) || !num(r.time) || !Number.isInteger(r.n) || (r.n as number) < 1 || (r.n as number) > 64) return null
  if (typeof r.dir !== 'boolean' || !nonNeg(r.err) || !nonNeg(r.naive) || !nonNeg(r.in80) || r.in80 > 1) return null
  if (r.up !== undefined && !(nonNeg(r.up) && r.up <= 1)) return null
  return {
    id: r.id, symbol: r.symbol, tf: r.tf as Timeframe, round: r.round, baseTime: r.baseTime, time: r.time, n: r.n as number, dir: r.dir, err: r.err, naive: r.naive, in80: r.in80,
    ...(r.up !== undefined && { up: r.up as number }),
  }
}

/** Takes an already JSON-parsed value; null when it is not exactly one well-formed booking line. */
export function parsePracticeLine(v: unknown): PracticeLine | null {
  if (!isObj(v) || v.v !== PRACTICE_FORMAT || !num(v.at)) return null
  const kinds = (['reset', 'open', 'exit', 'after', 'forecast'] as const).filter((k) => v[k] !== undefined)
  if (kinds.length !== 1) return null
  // A broken seen is dropped, never the line.
  const base: { v: 1; at: number; seen?: number } = { v: 1, at: v.at, ...(nonNeg(v.seen) && { seen: v.seen }) }
  if (kinds[0] === 'reset') { const reset = parseReset(v.reset); return reset && { ...base, reset } }
  if (kinds[0] === 'open') { const open = parseOpen(v.open); return open && { ...base, open } }
  if (kinds[0] === 'exit') { const exit = parseExit(v.exit); return exit && { ...base, exit } }
  if (kinds[0] === 'after') { const after = parseAfter(v.after); return after && { ...base, after } }
  const forecast = parseForecast(v.forecast)
  return forecast && { ...base, forecast }
}

const risk = (o: OpenRec) => (o.qty * Math.abs(o.price - o.stop)) / o.factor / o.rate

/** Money of one exit in account currency, after its fee. */
export function exitMoney(o: OpenRec, e: ExitRec): number {
  const dir = o.type === 'long' ? 1 : -1
  return ((e.price - o.price) * dir * e.qty) / o.factor / o.rate - e.fee
}

export type LedgerTrade = { open: OpenRec; exits: ExitRec[]; left: number; result: number; r: number; bookedAt: number }
export type Ledger = { currency: string | null; start: number; balance: number; trades: LedgerTrade[] }

/** Reads from the last reset line on; exits without an open line after it are ignored. Newest booking first. */
export function ledger(lines: PracticeLine[]): Ledger {
  let from = -1
  lines.forEach((l, i) => { if ('reset' in l) from = i })
  if (from < 0) return { currency: null, start: 0, balance: 0, trades: [] }
  const { start, currency } = (lines[from] as { reset: ResetRec }).reset
  const byId = new Map<string, LedgerTrade>()
  let balance = start
  for (const l of lines.slice(from + 1)) {
    if ('open' in l) {
      byId.set(l.open.id, { open: l.open, exits: [], left: l.open.qty, result: -l.open.fee, r: 0, bookedAt: l.at })
      balance -= l.open.fee
    } else if ('exit' in l) {
      const t = byId.get(l.exit.id)
      if (!t) continue
      const m = exitMoney(t.open, l.exit)
      t.exits.push(l.exit)
      t.left -= l.exit.qty
      t.result += m
      t.bookedAt = l.at
      balance += m
    }
  }
  const trades = [...byId.values()]
  for (const t of trades) t.r = risk(t.open) > 0 ? t.result / risk(t.open) : 0
  trades.sort((a, b) => b.bookedAt - a.bookedAt)
  return { currency, start, balance, trades }
}
