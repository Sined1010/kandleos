import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  forecastStats, forecastsInPeriod, hideFuture, hideFutureForecasts, inPeriod, journalCsv, journalForecasts, journalGroups, journalInsights,
  journalRounds, journalStats, journalTrades, type JournalForecast, type JournalTrade
} from './journal.ts'
import { ledger, type AfterRec, type ExitRec, type ForecastRec, type OpenRec, type PracticeLine } from './practice.ts'

const open = (o: Partial<OpenRec> = {}): OpenRec => ({
  id: 'A', symbol: 'AAPL', tf: '1h', type: 'long', time: 1000, price: 100, qty: 1, stop: 90, target: 120,
  fee: 0, spread: 0, rate: 1, factor: 1, currency: 'EUR', ...o,
})
const op = (at: number, o?: Partial<OpenRec>): PracticeLine => ({ v: 1, at, open: open(o) })
const ex = (at: number, e: Partial<ExitRec> = {}): PracticeLine => ({ v: 1, at, exit: { id: 'A', time: 2000, price: 110, qty: 1, fee: 0, reason: 'target', ...e } })
const af = (at: number, a: Partial<AfterRec> = {}): PracticeLine => ({ v: 1, at, after: { id: 'A', would: 'target', time: 3000, price: 120, ...a } })
const reset = (at: number): PracticeLine => ({ v: 1, at, reset: { id: 'r', start: 1000, currency: 'EUR' } })
/** The line as booked with the replay front at `seen`. */
const seenAt = (l: PracticeLine, seen: number): PracticeLine => ({ ...l, seen })
const none = new Set<string>()
// A finished trade built through journalTrades (price 100 -> exitPrice, risk 10 per piece).
const trade = (id: string, exitPrice: number, o: Partial<OpenRec> = {}, e: Partial<ExitRec> = {}, at = 10) =>
  journalTrades([op(at, { id, ...o }), ex(at + 1, { id, price: exitPrice, ...e })], none)[0]
const many = (n: number, wins: number, o: Partial<OpenRec> = {}): JournalTrade[] =>
  Array.from({ length: n }, (_, i) => trade('t' + i, i < wins ? 110 : 95, o))

test('journalTrades reads across resets', () => {
  const t = journalTrades([op(1, { id: 'A' }), ex(2, { id: 'A' }), reset(3), op(4, { id: 'B' }), ex(5, { id: 'B', price: 95 })], none)
  assert.deepEqual(t.map((x) => x.open.id), ['B', 'A'])
  assert.equal(t[1].result, 10)
  assert.equal(t[1].r, 1)
  assert.equal(t[1].win, true)
  assert.equal(t[1].end, 'target')
  assert.equal(t[0].win, false)
  assert.equal(t[1].firstAt, 1)
  assert.equal(journalTrades([ex(1), af(2)], none).length, 0)
})

test('journalTrades drops live ids', () => {
  const lines = [op(1, { id: 'A' }), op(2, { id: 'B' }), ex(3, { id: 'B' })]
  assert.deepEqual(journalTrades(lines, new Set(['A'])).map((x) => x.open.id), ['B'])
})

test('journalTrades first after wins', () => {
  const [t] = journalTrades([op(1), ex(2, { reason: 'manual' }), af(3, { would: 'stop', price: 90 }), af(4)], none)
  assert.equal(t.after?.would, 'stop')
})

test('journalTrades marks aborted', () => {
  const [t] = journalTrades([op(1, { fee: 1 }), ex(2, { qty: 0.4 })], none)
  assert.equal(t.aborted, true)
  assert.equal(t.result, 4 - 1)
})

test('three partial sells summing to the qty are not aborted', () => {
  const [t] = journalTrades([op(1), ex(2, { qty: 0.1 }), ex(3, { qty: 0.2 }), ex(4, { qty: 0.7 })], none)
  assert.equal(t.aborted, false)
})

test('inPeriod round and 7d with before', () => {
  const D = 86400000
  const a = trade('a', 110, { ctx: { round: 1 } }, {}, 1)
  const b = trade('b', 110, { ctx: { round: 5 } }, {}, 2)
  assert.deepEqual(inPeriod([b, a], 'round', 9), { now: [b], before: [a] })
  assert.deepEqual(inPeriod([trade('c', 110)], 'round', 9), { now: [], before: null })
  const now = 20 * D
  const t = [trade('n', 110, {}, {}, now - D), trade('o', 110, {}, {}, now - 8 * D), trade('x', 110, {}, {}, now - 20 * D + 1)]
  const r = inPeriod(t, '7d', now)
  assert.deepEqual(r.now.map((x) => x.open.id), ['n'])
  assert.deepEqual(r.before?.map((x) => x.open.id), ['o'])
  assert.equal(inPeriod(t, 'all', now).before, null)
})

const fcRec = (f: Partial<ForecastRec> = {}): ForecastRec => ({
  id: 'F', symbol: 'AAPL', tf: '1h', round: 1, baseTime: 1000, time: 8000, n: 2, dir: true, err: 0.01, naive: 0.02, in80: 1, ...f,
})
const fc = (at: number, f: Partial<ForecastRec> = {}): PracticeLine => ({ v: 1, at, forecast: fcRec(f) })
const jf = (f: Partial<JournalForecast> = {}): JournalForecast => ({ ...fcRec(f), at: 1, seen: 100, ...f })

test('journalForecasts reads forecast lines, falls back for seen', () => {
  const lines = [op(1), seenAt(fc(2, { id: 'a' }), 500), fc(3, { id: 'b' }), ex(4)]
  const f = journalForecasts(lines)
  assert.deepEqual(f.map((x) => [x.id, x.at, x.seen]), [['b', 3, 11600], ['a', 2, 500]])
  assert.equal(f[0].err, 0.01)
  assert.deepEqual(journalTrades(lines, none), journalTrades([op(1), ex(4)], none))
})

test('forecastStats averages', () => {
  const s = forecastStats([
    jf({ dir: true, err: 0.01, naive: 0.02, in80: 1 }), jf({ dir: false, err: 0.02, naive: 0.02, in80: 0.5 }), jf({ dir: true, err: 0.03, naive: 0.02, in80: 0 }),
  ])
  assert.deepEqual(s, { n: 3, clear: 3, hits: 2, err: 0.02, naive: 0.02, in80: 0.5 })
  assert.deepEqual(forecastStats([]), { n: 0, clear: 0, hits: 0, err: 0, naive: 0, in80: 0 })
})

test('forecastStats: direction only among clear forecasts, deviation over all', () => {
  const s = forecastStats([
    jf({ up: 0.7, dir: true, err: 0.01 }), jf({ up: 0.5, dir: false, err: 0.02 }), jf({ dir: false, err: 0.03 }), jf({ up: 0.4, dir: true, err: 0.02 }),
  ])
  assert.equal(s.n, 4)
  assert.equal(s.clear, 2)
  assert.equal(s.hits, 1)
  assert.equal(s.err, 0.02)
  assert.deepEqual(
    [forecastStats([jf({ up: 0.55, dir: true })]).clear, forecastStats([jf({ up: 0.55, dir: true })]).hits],
    [0, 0]
  )
})

test("inPeriod 'round' with shared rounds", () => {
  const a = trade('a', 110, { ctx: { round: 5 } }, {}, 1)
  const b = trade('b', 110, { ctx: { round: 5 } }, {}, 2)
  const f = [jf({ round: 6 })]
  const rounds = journalRounds([b, a], f)
  assert.deepEqual(rounds, [6, 5])
  assert.deepEqual(inPeriod([b, a], 'round', 9, rounds), { now: [], before: [b, a] })
  assert.deepEqual(forecastsInPeriod(f, 'round', 9, rounds), f)
  assert.deepEqual(inPeriod([b, a], 'round', 9, []), { now: [], before: null })
  assert.deepEqual(forecastsInPeriod(f, 'round', 9, []), [])
})

test('forecastsInPeriod 7d by at, all keeps everything', () => {
  const D = 86400000, now = 20 * D
  const f = [jf({ id: 'n', at: now - D }), jf({ id: 'o', at: now - 8 * D })]
  assert.deepEqual(forecastsInPeriod(f, '7d', now, []).map((x) => x.id), ['n'])
  assert.deepEqual(forecastsInPeriod(f, '30d', now, []).map((x) => x.id), ['n', 'o'])
  assert.equal(forecastsInPeriod(f, 'all', now, []), f)
})

test('hideFutureForecasts hides seen after the front except running rounds', () => {
  const f = [jf({ id: 'p', seen: 500 }), jf({ id: 'l', seen: 501 }), jf({ id: 'r', seen: 900, round: 7 }), jf({ id: 'o', symbol: 'MSFT', seen: 900 })]
  const r = hideFutureForecasts(f, { AAPL: 500 }, new Set([7]))
  assert.equal(r.hidden, 1)
  assert.deepEqual(r.shown.map((x) => x.id), ['p', 'r', 'o'])
  assert.equal(hideFutureForecasts(f, { AAPL: 500 }, new Set()).hidden, 2)
})

test('hideFuture hides trades known after the front of the replayed symbol only and strips a later after', () => {
  const past = journalTrades([seenAt(op(1, { id: 'p', time: 100 }), 100), seenAt(ex(2, { id: 'p', time: 200 }), 300)], none)[0]
  // Exit time (bar start) before the front, but only known at the bar's end after it.
  const late = journalTrades([seenAt(op(1, { id: 'l', time: 100 }), 100), seenAt(ex(2, { id: 'l', time: 400 }), 600)], none)[0]
  const other = trade('o', 110, { symbol: 'MSFT', time: 900 }, { time: 950 })
  const [wa] = journalTrades([
    seenAt(op(1, { id: 'w', time: 100 }), 100), seenAt(ex(2, { id: 'w', time: 200, reason: 'manual' }), 200), seenAt(af(3, { id: 'w', time: 300 }), 700),
  ], none)
  assert.equal(wa.afterSeen, 700)
  const r = hideFuture([past, late, other, wa], { AAPL: 500 }, new Set())
  assert.equal(r.hidden, 1)
  assert.deepEqual(r.shown.map((x) => x.open.id), ['p', 'o', 'w'])
  assert.equal(r.shown[2].after, undefined)
  assert.equal(r.shown[2].afterSeen, undefined)
  assert.ok(hideFuture([wa], { AAPL: 700 }, new Set()).shown[0].after)
})

test('hideFuture: known at the front is shown, after it hidden; the running round keeps its trades', () => {
  const [t] = journalTrades([seenAt(op(1, { id: 'm', time: 100, ctx: { round: 7 } }), 100), seenAt(ex(2, { id: 'm', time: 500, reason: 'manual' }), 500)], none)
  assert.equal(hideFuture([t], { AAPL: 500 }, new Set()).hidden, 0)
  assert.equal(hideFuture([t], { AAPL: 499 }, new Set()).hidden, 1)
  assert.equal(hideFuture([t], { AAPL: 499 }, new Set([7])).hidden, 0)
})

test('hideFuture without seen (older lines): known at time + one bar of the order size', () => {
  // A 1h order, exit in the bar starting at 3600: known from 7200 on.
  const [t] = journalTrades([op(1, { time: 0 }), ex(2, { time: 3600 }), af(3, { time: 7200 })], none)
  assert.equal(t.seen, 7200)
  assert.equal(t.afterSeen, 10800)
  assert.equal(hideFuture([t], { AAPL: 3600 + 900 }, new Set()).hidden, 1)
  const r = hideFuture([t], { AAPL: 7200 }, new Set())
  assert.equal(r.hidden, 0)
  assert.equal(r.shown[0].after, undefined)
  assert.ok(hideFuture([t], { AAPL: 10800 }, new Set()).shown[0].after)
})

test('journalStats', () => {
  const manual = trade('m', 105, {}, { reason: 'manual' }) // +5 = win
  assert.equal(journalStats([manual]).wins, 1)
  const [ab] = journalTrades([op(1, { id: 'q', fee: 1 }), ex(2, { id: 'q', qty: 0.5 })], none) // aborted, +4
  const s = journalStats([manual, ab])
  assert.equal(s.count, 1)
  assert.equal(s.wins, 1)
  assert.equal(s.money.EUR, 9)
  assert.equal(s.profitFactorR, null)
  const mixed = journalStats([trade('u', 105, { currency: 'USD' }), trade('e', 95), manual])
  assert.deepEqual(mixed.money, { USD: 5, EUR: 0 })
  assert.equal(mixed.profitFactorR, 2)
  assert.equal(mixed.avgR, (0.5 - 0.5 + 0.5) / 3)
  assert.equal(mixed.curve.length, 3)
  assert.equal(mixed.curve[2].r, 0.5)
})

test('journalGroups', () => {
  const g = journalGroups([
    trade('a', 110), // no ctx
    trade('b', 110, { ctx: { round: 1, fc: 'down', trend: 'up', patterns: ['hammer' as never, 'hammer' as never] } }),
    trade('c', 90, { type: 'short', ctx: { round: 1 } }, {}),
  ])
  assert.deepEqual(g.ai.map((x) => [x.key, x.n]).sort(), [['against', 1], ['none', 1]])
  assert.equal(g.trend.length, 1)
  assert.equal(g.trend[0].key, 'with')
  assert.equal(g.patterns[0].n, 1)
  assert.equal(g.patterns[0].label, 'Hammer')
  assert.equal(g.side.reduce((s, x) => s + x.n, 0), 3)
  const [m] = journalTrades([op(1, { id: 'm' }), ex(2, { id: 'm', price: 105, reason: 'manual' }), af(3, { id: 'm', price: 120 })], none)
  assert.deepEqual(journalGroups([m]).early, { n: 1, target: 1, leftR: 1.5 })
})

test('journalInsights', () => {
  const few = 'Noch zu wenige Trades für eine Aussage'
  assert.deepEqual(journalInsights(journalGroups(many(4, 4, { ctx: { round: 1 } }))).map((i) => i.text), [few, few, few])
  const ins = journalInsights(journalGroups(many(5, 3, { ctx: { round: 1, patterns: ['hammer' as never] } })))
  assert.equal(ins.length, 3)
  assert.equal(ins[0].kind, 'good')
  assert.equal(ins[0].params.n, 5)
  assert.equal(ins[0].params.wins, 3)
  assert.equal(ins[2].params.wins, 3)
  assert.equal(ins[2].params.group, 'Hammer')
  assert.deepEqual(ins[1].text, few) // all groups positive: nothing costs money
  const lose = journalInsights(journalGroups(many(5, 0, { ctx: { round: 1 } })))
  assert.equal(lose[0].text, few) // best group is still <= 0 R
  assert.equal(lose[1].kind, 'bad')
  assert.equal(lose[1].params.n, 5)
})

// n manual sells at 105 (+0.5 R) with an after record; the first `target` of them would have reached 120.
const manualSells = (n: number, target: number, o: Partial<OpenRec> = {}) => journalTrades(
  Array.from({ length: n }, (_, i) => [
    op(10 * i, { id: 'm' + i, ...o }), ex(10 * i + 1, { id: 'm' + i, price: 105, reason: 'manual' }),
    af(10 * i + 2, { id: 'm' + i, would: i < target ? 'target' : 'stop', price: i < target ? 120 : 90 }),
  ]).flat(), none)

test('journalInsights falls back to selling too early', () => {
  const few = 'Noch zu wenige Trades für eine Aussage'
  const bad = journalInsights(journalGroups(manualSells(5, 3)))[1]
  assert.equal(bad.kind, 'bad')
  assert.match(bad.text, /zu früh/)
  assert.deepEqual(bad.params, { target: 3, n: 5, leftR: 4.5 })
  assert.equal(journalInsights(journalGroups(manualSells(4, 4)))[1].text, few)
  assert.equal(journalInsights(journalGroups(manualSells(5, 2)))[1].text, few)
  // A negative group wins over the fallback.
  const ins = journalInsights(journalGroups([...manualSells(5, 3), ...many(5, 5, { type: 'short', stop: 110 })]))[1]
  assert.match(ins.text, /{group}/)
  assert.equal(ins.params.group, 'Short')
})

test('aborted trades stay out of groups and insights', () => {
  const ab = journalTrades(Array.from({ length: 6 }, (_, i) => [op(i, { id: 'a' + i, ctx: { round: 1, patterns: ['hammer' as never] } }), ex(i, { id: 'a' + i, qty: 0.5 })]).flat(), none)
  assert.equal(ab.every((t) => t.aborted), true)
  const g = journalGroups(ab)
  assert.deepEqual([g.ai, g.patterns, g.trend, g.side], [[], [], [], []])
  assert.equal(journalInsights(g).every((i) => i.text === 'Noch zu wenige Trades für eine Aussage'), true)
})

test('best pattern needs at least one win', () => {
  const ins = journalInsights(journalGroups(many(5, 0, { ctx: { round: 1, patterns: ['hammer' as never] } })))
  assert.equal(ins[2].text, 'Noch zu wenige Trades für eine Aussage')
})

const H = Array.from({ length: 19 }, (_, i) => 'h' + i)
const csvTrade = () => journalTrades([op(5000, { id: 'C', qty: 2, price: 100.5, ctx: { round: 1, patterns: ['doji'], fc: 'up', trend: 'down' } }),
  ex(6000, { id: 'C', qty: 1, price: 110, time: 2000 }), ex(7000, { id: 'C', qty: 1, price: 120, time: 3000, fee: 0.5 }), af(8000, { id: 'C' })], none)
test('csv de uses semicolon and comma decimals', () => {
  const rows = journalCsv(csvTrade(), 'de', H).split('\r\n')
  const c = rows[1].split(';')
  assert.equal(rows[0], '﻿' + H.join(';'))
  assert.equal(c[0], new Date(7000).toISOString())
  assert.equal(c[5], '100,5')
  assert.equal(c[9], new Date(3000000).toISOString())
  assert.equal(c[10], '115') // (110+120)/2 weighted by qty
  assert.equal(c[11], 'target')
  assert.equal(c[15], 'doji') // the stable pattern id, not the display name
  assert.equal(c.length, 19)
})
test('csv en', () => {
  const c = journalCsv(csvTrade(), 'en', H).split('\r\n')[1].split(',')
  assert.equal(c[5], '100.5')
  assert.equal(c[16], 'up')
})
test('csv quotes a field with the separator', () => {
  const out = journalCsv(csvTrade(), 'en', ['a,b', 'q"x'])
  assert.ok(out.startsWith('﻿"a,b","q""x"\r\n'))
})
test('csv marks an aborted trade and leaves its R empty', () => {
  const t = journalTrades([op(1, { id: 'q', qty: 2 }), ex(2, { id: 'q', qty: 1, reason: 'manual' })], none)
  assert.equal(t[0].aborted, true)
  const c = journalCsv(t, 'en', H).split('\r\n')[1].split(',')
  assert.equal(c[11], 'aborted')
  assert.equal(c[12], '10')
  assert.equal(c[14], '')
})
test('csv text cells cannot start a spreadsheet formula; numbers keep their minus', () => {
  // Lines main refused could reach the window's journal (audit run-2, 08.12.): the CSV does not rely on that check alone.
  const t = journalTrades([op(1, { id: 'F', symbol: '=HYPERLINK("x")', currency: '+1', ctx: { round: 1, patterns: ['@p' as never], fc: 'up', trend: 'down' } }), ex(2, { id: 'F', price: 50, qty: 1 })], none)
  const c = journalCsv(t, 'en', H).split('\r\n')[1].split(',')
  assert.equal(c[1], `"'=HYPERLINK(""x"")"`)
  assert.equal(c[13], "'+1")
  assert.equal(c[15], "'@p")
  assert.ok(c[12].startsWith('-'), c[12])
})
test('csv starts with BOM', () => assert.equal(journalCsv([], 'de', ['x']), '﻿x\r\n'))
test('csv averages exit prices', () => {
  const t = journalTrades([op(1, { id: 'D', qty: 3 }), ex(2, { id: 'D', qty: 1, price: 100 }), ex(3, { id: 'D', qty: 2, price: 130 })], none)
  assert.equal(journalCsv(t, 'en', ['x']).split('\r\n')[1].split(',')[10], '120')
})

test('journalStats money and R equal the ledger (rate, factor 100, short, partial exits, fees)', () => {
  const o = { id: 'q', type: 'short' as const, price: 100, qty: 3, stop: 110, target: 80, fee: 1.5, spread: 0.1, rate: 1.1, factor: 100 }
  const lines = [
    reset(0), op(1, o), ex(2, { id: 'q', time: 2000, price: 90, qty: 1, fee: 1.5, reason: 'manual' }),
    ex(3, { id: 'q', time: 3000, price: 105, qty: 2, fee: 1.5, reason: 'stop' }), af(4, { id: 'q', would: 'stop', price: 110 }),
  ]
  const l = ledger(lines), s = journalStats(journalTrades(lines, none))
  assert.ok(Math.abs(l.balance - l.start - s.money.EUR) < 1e-12)
  assert.ok(Math.abs(l.trades[0].result - s.money.EUR) < 1e-12)
  assert.ok(Math.abs(l.trades[0].r - s.avgR) < 1e-12)
  assert.notEqual(s.avgR, 0)
})
