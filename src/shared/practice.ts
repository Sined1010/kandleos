// Paper trading: booking lines (reset / open / exit) kept in a JSONL file by main, and the ledger derived from them.
// Pure functions; the file layer does the JSON.parse and the appending.
import { TF_SECONDS, type Timeframe } from './types.ts'

export const PRACTICE_FORMAT = 1

export type ExitReason = 'target' | 'stop' | 'edge' | 'manual' | 'replayEnd' | 'delete'
export type ResetRec = { id: string; start: number; currency: string }
/**
 * price: fill price including the spread, in chart units. rate: price-currency units per 1 account-currency unit.
 * time (s): the start of the revealed bar it filled in, or the front's time (end of the latest bar) for an immediate fill.
 */
export type OpenRec = {
  id: string; symbol: string; tf: Timeframe; type: 'long' | 'short'; time: number; price: number
  qty: number; stop: number; target: number; fee: number; spread: number; rate: number; factor: number; currency: string
}
/** time (s): the start of the bar for target, stop and an end inside a bar; the box end for an end reached between bars (edge); the front's time (end of the latest bar) for manual, replayEnd and delete. */
export type ExitRec = { id: string; time: number; price: number; qty: number; fee: number; reason: ExitReason }
/** at: wall clock (ms) of the booking. */
export type PracticeLine = { v: 1; at: number } & ({ reset: ResetRec } | { open: OpenRec } | { exit: ExitRec })

const REASONS: readonly string[] = ['target', 'stop', 'edge', 'manual', 'replayEnd', 'delete']
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const pos = (v: unknown): v is number => num(v) && v > 0
const nonNeg = (v: unknown): v is number => num(v) && v >= 0
const str = (v: unknown): v is string => typeof v === 'string' && v !== ''

function parseReset(r: unknown): ResetRec | null {
  if (!isObj(r) || !str(r.id) || !nonNeg(r.start) || !str(r.currency)) return null
  return { id: r.id, start: r.start, currency: r.currency }
}

function parseOpen(r: unknown): OpenRec | null {
  if (!isObj(r) || !str(r.id) || !str(r.symbol) || !str(r.currency)) return null
  if (typeof r.tf !== 'string' || !Object.hasOwn(TF_SECONDS, r.tf)) return null
  if (r.type !== 'long' && r.type !== 'short') return null
  if (!num(r.time) || !pos(r.price) || !pos(r.qty) || !num(r.stop) || !num(r.target)) return null
  if (!nonNeg(r.fee) || !nonNeg(r.spread) || !pos(r.rate) || !pos(r.factor)) return null
  return {
    id: r.id, symbol: r.symbol, tf: r.tf as Timeframe, type: r.type, time: r.time, price: r.price, qty: r.qty,
    stop: r.stop, target: r.target, fee: r.fee, spread: r.spread, rate: r.rate, factor: r.factor, currency: r.currency,
  }
}

function parseExit(r: unknown): ExitRec | null {
  if (!isObj(r) || !str(r.id) || !num(r.time) || !pos(r.price) || !pos(r.qty) || !nonNeg(r.fee)) return null
  if (typeof r.reason !== 'string' || !REASONS.includes(r.reason)) return null
  return { id: r.id, time: r.time, price: r.price, qty: r.qty, fee: r.fee, reason: r.reason as ExitReason }
}

/** Takes an already JSON-parsed value; null when it is not exactly one well-formed booking line. */
export function parsePracticeLine(v: unknown): PracticeLine | null {
  if (!isObj(v) || v.v !== PRACTICE_FORMAT || !num(v.at)) return null
  const kinds = (['reset', 'open', 'exit'] as const).filter((k) => v[k] !== undefined)
  if (kinds.length !== 1) return null
  const at = v.at
  if (kinds[0] === 'reset') { const reset = parseReset(v.reset); return reset && { v: 1, at, reset } }
  if (kinds[0] === 'open') { const open = parseOpen(v.open); return open && { v: 1, at, open } }
  const exit = parseExit(v.exit)
  return exit && { v: 1, at, exit }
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
