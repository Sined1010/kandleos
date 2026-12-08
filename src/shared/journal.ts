// Practice journal maths: booking lines -> trades -> periods, stats, groups and three insight sentences. Pure functions.
import { trend } from './forecast.ts'
import { msg } from './i18n.ts'
import { PATTERN_NAME } from './patterns.ts'
import { exitMoney, type AfterRec, type ExitReason, type ExitRec, type ForecastRec, type OpenRec, type PracticeLine } from './practice.ts'
import { TF_SECONDS } from './types.ts'

/** seen / afterSeen (s): the replay front from which on its open and exits / its after line were known (hideFuture). */
export type JournalTrade = {
  open: OpenRec; exits: ExitRec[]; after?: AfterRec; result: number; r: number; win: boolean
  aborted: boolean; end?: ExitReason; bookedAt: number; firstAt: number; seen: number; afterSeen?: number
}

const DAY = 86400000
const MIN_TRADES = 5

/** Across all lines (resets ignored), one trade per open id, newest booking first. `live` = ids still waiting/open in a replay. */
export function journalTrades(lines: PracticeLine[], live: Set<string>): JournalTrade[] {
  const byId = new Map<string, JournalTrade>()
  // shortcut: lines from before `seen` count as known at the end of a bar of the order's size starting at their time
  // (a fill or exit in a bigger bar shows early, one at the front a bar late); exact for every line booked since.
  const seen = (l: PracticeLine, time: number, o: OpenRec) => l.seen ?? time + TF_SECONDS[o.tf]
  for (const l of lines) {
    if ('open' in l) {
      const o = l.open
      byId.set(o.id, { open: o, exits: [], result: -o.fee, r: 0, win: false, aborted: false, bookedAt: l.at, firstAt: l.at, seen: seen(l, o.time, o) })
    } else if ('exit' in l) {
      const t = byId.get(l.exit.id)
      if (!t) continue
      t.exits.push(l.exit)
      t.result += exitMoney(t.open, l.exit)
      t.bookedAt = l.at
      t.seen = Math.max(t.seen, seen(l, l.exit.time, t.open))
    } else if ('after' in l) {
      const t = byId.get(l.after.id)
      if (t && !t.after) { t.after = l.after; t.afterSeen = seen(l, l.after.time, t.open) }
    }
  }
  const out = [...byId.values()].filter((t) => !live.has(t.open.id))
  for (const t of out) {
    const o = t.open
    const risk = (o.qty * Math.abs(o.price - o.stop)) / o.factor / o.rate
    t.r = risk > 0 ? t.result / risk : 0
    t.win = t.result > 0
    // Same rule as hasLeft in renderer/lib/practice.ts (shared/ must not import from renderer/).
    t.aborted = o.qty - t.exits.reduce((s, e) => s + e.qty, 0) > o.qty * 1e-9
    t.end = t.exits.at(-1)?.reason
  }
  return out.sort((a, b) => b.bookedAt - a.bookedAt)
}

/** seen (s): line.seen, or for older lines the end of the bar at `time` (as journalTrades). */
export type JournalForecast = ForecastRec & { at: number; seen: number }
export const MIN_FORECASTS = 5

/** The settled replay forecasts, newest booking first. */
export function journalForecasts(lines: PracticeLine[]): JournalForecast[] {
  return lines
    .flatMap((l) => ('forecast' in l ? [{ ...l.forecast, at: l.at, seen: l.seen ?? l.forecast.time + TF_SECONDS[l.forecast.tf] }] : []))
    .sort((a, b) => b.at - a.at)
}

/**
 * Means of err/naive/in80 over all n; all 0 when the list is empty. clear: forecasts with a clear direction (chance
 * outside 40–60 %, or from before the chance was stored); hits: right directions among them.
 */
export type ForecastStats = { n: number; clear: number; hits: number; err: number; naive: number; in80: number }

export function forecastStats(list: JournalForecast[]): ForecastStats {
  const n = list.length
  const mean = (f: (x: JournalForecast) => number) => (n ? list.reduce((s, x) => s + f(x), 0) / n : 0)
  const clear = list.filter((x) => x.up === undefined || trend(x.up) !== 'flat')
  return { n, clear: clear.length, hits: clear.filter((x) => x.dir).length, err: mean((x) => x.err), naive: mean((x) => x.naive), in80: mean((x) => x.in80) }
}

/** Rounds of trades and forecasts together, unique, newest first (so 'round' means the same round for both). */
export function journalRounds(trades: JournalTrade[], forecasts: JournalForecast[]): number[] {
  const all = [...trades.flatMap((t) => (t.open.ctx ? [t.open.ctx.round] : [])), ...forecasts.map((f) => f.round)]
  return [...new Set(all)].sort((a, b) => b - a)
}

export type Period = 'round' | '7d' | '30d' | 'all'

/** The period and the one before it ('round': rounds[0] and rounds[1]; 7d/30d: by `at`). */
function split<T>(list: T[], p: Period, now: number, rounds: number[], round: (x: T) => number | undefined, at: (x: T) => number) {
  if (p === 'all') return { now: list, before: null }
  if (p === 'round') {
    const of = (r: number) => list.filter((x) => round(x) === r)
    if (!rounds.length) return { now: [], before: null }
    return { now: of(rounds[0]), before: rounds.length > 1 ? of(rounds[1]) : null }
  }
  const n = (p === '7d' ? 7 : 30) * DAY
  const between = (from: number, to: number) => list.filter((x) => at(x) > from && at(x) <= to)
  return { now: between(now - n, now), before: between(now - 2 * n, now - n) }
}

/** rounds: from journalRounds, so trades and forecasts share the last round; without it the trades' own rounds. */
export function inPeriod(trades: JournalTrade[], p: Period, now: number, rounds?: number[]): { now: JournalTrade[]; before: JournalTrade[] | null } {
  return split(trades, p, now, rounds ?? journalRounds(trades, []), (t) => t.open.ctx?.round, (t) => t.bookedAt)
}

export function forecastsInPeriod(list: JournalForecast[], p: Period, now: number, rounds: number[]): JournalForecast[] {
  return split(list, p, now, rounds, (f) => f.round, (f) => f.at).now
}

/** As hideFuture: a forecast known after its symbol's front is hidden, except from the running rounds. */
export function hideFutureForecasts(list: JournalForecast[], fronts: Record<string, number>, rounds: Set<number>): { shown: JournalForecast[]; hidden: number } {
  const shown = list.filter((f) => fronts[f.symbol] === undefined || rounds.has(f.round) || f.seen <= fronts[f.symbol])
  return { shown, hidden: list.length - shown.length }
}

/**
 * fronts: earliest replay front per symbol; rounds: replay rounds still running (their trades always stay). A trade whose
 * open or an exit became known after the front is hidden; an after line known after it is left out.
 */
export function hideFuture(trades: JournalTrade[], fronts: Record<string, number>, rounds: Set<number>): { shown: JournalTrade[]; hidden: number } {
  const shown: JournalTrade[] = []
  let hidden = 0
  for (const t of trades) {
    const front = fronts[t.open.symbol]
    if (front === undefined || (t.open.ctx && rounds.has(t.open.ctx.round))) { shown.push(t); continue }
    if (t.seen > front) { hidden++; continue }
    if (t.afterSeen !== undefined && t.afterSeen > front) { const { after: _a, afterSeen: _s, ...rest } = t; shown.push(rest); continue }
    shown.push(t)
  }
  return { shown, hidden }
}

export type Stats = {
  count: number; wins: number; money: Record<string, number>; avgR: number; expectancyR: number; profitFactorR: number | null
  curve: { at: number; sum: Record<string, number>; r: number }[]
}

export function journalStats(trades: JournalTrade[]): Stats {
  const money: Record<string, number> = {}
  const curve: Stats['curve'] = []
  let r = 0, count = 0, wins = 0, pos = 0, neg = 0
  for (const t of [...trades].sort((a, b) => a.bookedAt - b.bookedAt)) {
    money[t.open.currency] = (money[t.open.currency] ?? 0) + t.result
    if (!t.aborted) {
      count++; r += t.r
      if (t.win) wins++
      if (t.r > 0) pos += t.r
      else neg -= t.r
    }
    curve.push({ at: t.bookedAt, sum: { ...money }, r })
  }
  const avgR = count ? r / count : 0
  // Win rate x average win + loss rate x average loss is the same number as the plain average R.
  return { count, wins, money, avgR, expectancyR: avgR, profitFactorR: neg > 0 ? pos / neg : null, curve }
}

export type Group = { key: string; label: string; n: number; wins: number; sumR: number }
export type Groups = ReturnType<typeof journalGroups>

const LABELS: Record<string, string> = {
  with: msg('mit KI-Prognose'), against: msg('gegen KI-Prognose'), none: msg('ohne klare KI-Prognose'),
  trendWith: msg('mit dem Trend'), trendAgainst: msg('gegen den Trend'), long: msg('Long'), short: msg('Short'),
}

/** Group labels are German texts (patterns: the PATTERN_NAME display name); the caller translates them with t(). Aborted trades are left out. */
export function journalGroups(trades: JournalTrade[]) {
  const maps = { ai: new Map<string, Group>(), patterns: new Map<string, Group>(), trend: new Map<string, Group>(), side: new Map<string, Group>() }
  const add = (m: Map<string, Group>, key: string, label: string, t: JournalTrade) => {
    const g = m.get(key) ?? { key, label, n: 0, wins: 0, sumR: 0 }
    g.n++; g.sumR += t.r; if (t.win) g.wins++
    m.set(key, g)
  }
  const early = { n: 0, target: 0, leftR: 0 }
  for (const t of trades) {
    if (t.aborted) continue
    const o = t.open, c = o.ctx, d = o.type === 'long' ? 1 : -1
    add(maps.side, o.type, LABELS[o.type], t)
    if (c) {
      const ai = !c.fc ? 'none' : (c.fc === 'up') === (d === 1) ? 'with' : 'against'
      add(maps.ai, ai, LABELS[ai], t)
      for (const p of new Set(c.patterns)) add(maps.patterns, p, PATTERN_NAME[p], t)
      if (c.trend) { const k = (c.trend === 'up') === (d === 1) ? 'with' : 'against'; add(maps.trend, k, LABELS[k === 'with' ? 'trendWith' : 'trendAgainst'], t) }
    }
    const last = t.exits.at(-1)
    if (t.end === 'manual' && t.after && last) {
      early.n++
      const risk = Math.abs(o.price - o.stop)
      if (t.after.would === 'target') { early.target++; if (risk > 0) early.leftR += ((t.after.price - last.price) * d) / risk }
    }
  }
  const list = (m: Map<string, Group>) => [...m.values()]
  return { ai: list(maps.ai), patterns: list(maps.patterns), trend: list(maps.trend), side: list(maps.side), early }
}

export type Insight = { kind: 'good' | 'bad' | 'pattern'; text: string; params: Record<string, string | number> }

const FEW = (kind: Insight['kind']): Insight => ({ kind, text: msg('Noch zu wenige Trades für eine Aussage'), params: {} })
const r2 = (x: number) => Math.round(x * 100) / 100
const avg = (g: Group) => g.sumR / g.n

/** Exactly three: good, bad, pattern. Params group = the group's (German) label for the caller to translate. */
export function journalInsights(g: Groups): Insight[] {
  const all = [...g.ai, ...g.patterns, ...g.trend, ...g.side].filter((x) => x.n >= MIN_TRADES)
  const sorted = [...all].sort((a, b) => avg(b) - avg(a))
  const best = sorted[0], worst = sorted.at(-1)
  const p = (x: Group) => ({ group: x.label, n: x.n, wins: x.wins, avgR: r2(avg(x)) })
  const good: Insight = best && avg(best) > 0 ? { kind: 'good', text: msg('Das läuft gut: {group}. {wins} von {n} im Plus, im Schnitt {avgR} R.'), params: p(best) } : FEW('good')
  let bad = FEW('bad')
  if (worst && avg(worst) < 0) bad = { kind: 'bad', text: msg('Das kostet dich Geld: {group}. {wins} von {n} im Plus, im Schnitt {avgR} R.'), params: p(worst) }
  else if (g.early.n >= MIN_TRADES && g.early.target * 2 > g.early.n) {
    bad = { kind: 'bad', text: msg('Das kostet dich Geld: Du verkaufst oft zu früh. Bei {target} von {n} Handverkäufen wäre das Ziel erreicht worden ({leftR} R liegen gelassen).'), params: { target: g.early.target, n: g.early.n, leftR: r2(g.early.leftR) } }
  }
  const pat = g.patterns.filter((x) => x.n >= MIN_TRADES && x.wins > 0).sort((a, b) => b.wins / b.n - a.wins / a.n || b.n - a.n)[0]
  const pattern: Insight = pat ? { kind: 'pattern', text: msg('Dein bestes Muster: {group}. {wins} von {n} im Plus.'), params: { group: pat.label, n: pat.n, wins: pat.wins } } : FEW('pattern')
  return [good, bad, pattern]
}

/**
 * CSV for Excel: BOM, CRLF, DE `;` + decimal comma, EN `,` + dot. `head` = the caller's translated column names (spec 6.6 order).
 * Word cells (direction, exit reason or `aborted`, pattern ids, fc, trend, would) stay raw/stable; only the header is translated.
 * An aborted trade has no R.
 */
export function journalCsv(trades: JournalTrade[], lang: 'de' | 'en', head: string[]): string {
  const sep = lang === 'de' ? ';' : ','
  const n = (x: number) => { const s = x.toFixed(8).replace(/\.?0+$/, ''); return lang === 'de' ? s.replace('.', ',') : s }
  const iso = (ms: number) => new Date(ms).toISOString()
  const cell = (v: string) => (v.includes(sep) || /["\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)
  // A text cell a spreadsheet would read as a formula gets a leading ': lines main refused once reached the window's
  // journal (audit run-2, 08.12.), so the CSV does not rest on that check alone. Numbers keep their minus.
  const txt = (v: string) => (/^[=+\-@\t\r]/.test(v) ? "'" + v : v)
  const rows = trades.map((t) => {
    const o = t.open, c = o.ctx
    const q = t.exits.reduce((s, e) => s + e.qty, 0)
    const last = t.exits.at(-1)
    return [
      iso(t.bookedAt), txt(o.symbol), txt(o.tf), txt(o.type), iso(o.time * 1000), n(o.price), n(o.qty), n(o.stop), n(o.target),
      last ? iso(last.time * 1000) : '', q > 0 ? n(t.exits.reduce((s, e) => s + e.price * e.qty, 0) / q) : '', t.aborted ? 'aborted' : txt(t.end ?? ''),
      n(t.result), txt(o.currency), t.aborted ? '' : n(t.r), txt((c?.patterns ?? []).join(' / ')), txt(c?.fc ?? ''), txt(c?.trend ?? ''), txt(t.after?.would ?? ''),
    ]
  })
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n'
}
