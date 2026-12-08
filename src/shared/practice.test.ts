import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exitMoney, ledger, parsePracticeLine, type ExitRec, type OpenRec, type PracticeLine } from './practice.ts'
import { PATTERN_LEN, type PatternId } from './patterns.ts'

const open = (o: Partial<OpenRec> = {}): OpenRec => ({
  id: 'A', symbol: 'AAPL', tf: '1h', type: 'long', time: 1000, price: 100, qty: 2, stop: 95, target: 110,
  fee: 0, spread: 0, rate: 1, factor: 1, currency: 'EUR', ...o,
})
const exit = (e: Partial<ExitRec> = {}): ExitRec => ({ id: 'A', time: 2000, price: 110, qty: 2, fee: 0, reason: 'target', ...e })
const reset = (at: number, start: number): PracticeLine => ({ v: 1, at, reset: { id: 'r' + at, start, currency: 'EUR' } })
const op = (at: number, o?: Partial<OpenRec>): PracticeLine => ({ v: 1, at, open: open(o) })
const ex = (at: number, e?: Partial<ExitRec>): PracticeLine => ({ v: 1, at, exit: exit(e) })

test('parsePracticeLine accepts the three kinds and rejects broken ones', () => {
  for (const l of [reset(1, 10000), op(2), ex(3)]) assert.deepEqual(parsePracticeLine(JSON.parse(JSON.stringify(l))), l)
  const good = op(2)
  const bad = (patch: object) => parsePracticeLine({ ...good, ...patch })
  assert.equal(bad({ v: 2 }), null)
  assert.equal(parsePracticeLine({ v: 1, open: open() }), null)
  assert.equal(bad({ open: open({ qty: 0 }) }), null)
  assert.equal(bad({ open: open({ qty: -1 }) }), null)
  assert.equal(bad({ open: open({ price: NaN }) }), null)
  assert.equal(bad({ open: open({ tf: 'x' as never }) }), null)
  assert.equal(bad({ open: open({ type: 'x' as never }) }), null)
  assert.equal(bad({ open: open({ fee: -1 }) }), null)
  // A stop or target dragged below zero is still a line (risk uses the distance); only a non-number is broken.
  const odd = op(2, { stop: -0.5, target: 0 })
  assert.deepEqual(parsePracticeLine(JSON.parse(JSON.stringify(odd))), odd)
  assert.equal(bad({ open: open({ stop: NaN }) }), null)
  assert.equal(parsePracticeLine(ex(3, { reason: 'x' as never })), null)
  assert.equal(bad({ exit: exit() }), null)
  assert.equal(parsePracticeLine(null), null)
  for (const p of [{ rate: 0 }, { factor: 0 }, { spread: -1 }]) assert.equal(bad({ open: open(p) }), null)
  assert.equal(bad({ at: Infinity }), null)
  assert.equal(bad({ at: NaN }), null)
  assert.equal(parsePracticeLine(reset(1, 10000) && { v: 1, at: 1, reset: { id: 'r', start: 1, currency: '' } }), null)
  assert.equal(parsePracticeLine({ v: 1, at: 1, reset: { id: 'r', start: -1, currency: 'EUR' } }), null)
  assert.equal(parsePracticeLine({ v: 1, at: 1 }), null)
  assert.equal(parsePracticeLine(ex(3, { price: 0 })), null)
  assert.equal(parsePracticeLine(ex(3, { qty: 0 })), null)
  assert.equal(parsePracticeLine(ex(3, { qty: -1 })), null)
  assert.deepEqual(parsePracticeLine({ ...good, extra: 1 }), good)
})

test('parsePracticeLine refuses a symbol or currency that is no ticker or currency code (CSV export, 08.12. audit)', () => {
  for (const p of [{ symbol: '=HYPERLINK("x")' }, { symbol: '+1' }, { symbol: 'aapl' }, { currency: '@SUM(A1)' }, { currency: 'EURO' }]) {
    assert.equal(parsePracticeLine(op(2, p)), null, JSON.stringify(p))
  }
  assert.equal(parsePracticeLine({ v: 1, at: 1, reset: { id: 'r', start: 1, currency: '=1+1' } }), null)
  for (const s of ['SAP.DE', '^GSPC', 'EURUSD=X', 'BTCUSDT']) assert.ok(parsePracticeLine(op(2, { symbol: s })), s)
})

test('exitMoney counts direction, factor, rate and the fee', () => {
  assert.equal(exitMoney(open(), exit({ fee: 1 })), 19)
  assert.equal(exitMoney(open({ type: 'short' }), exit({ fee: 1 })), -21)
  const gbp = exitMoney(open({ price: 5000, factor: 100, rate: 0.85 }), exit({ price: 5100, qty: 10 }))
  assert.ok(Math.abs(gbp - 11.7647) < 1e-3)
})

test('ledger: balance = start − entry fees + exit money since the last reset', () => {
  const lines = [reset(1, 10000), op(2, { fee: 1 }), ex(3, { qty: 1, fee: 1 })]
  const l = ledger(lines)
  assert.equal(l.balance, 10008)
  assert.equal(l.currency, 'EUR')
  assert.equal(l.trades[0].left, 1)
  const l2 = ledger([...lines, reset(4, 5000)])
  assert.equal(l2.balance, 5000)
  assert.deepEqual(l2.trades, [])
})

test('ledger: R measures against the original stop', () => {
  const t = ledger([reset(1, 10000), op(2, { qty: 10 }), ex(3, { qty: 10 })]).trades[0]
  assert.equal(t.result, 100)
  assert.equal(t.r, 2)
})

test('ledger: zero risk (stop == fill price) gives r 0, not NaN', () => {
  const t = ledger([reset(1, 100), op(2, { stop: 100 }), ex(3)]).trades[0]
  assert.equal(t.r, 0)
})

test('ledger ignores exits of unknown trades and sorts newest booking first', () => {
  const l = ledger([reset(1, 100), ex(2, { id: 'ghost' }), op(3, { id: 'A' }), op(4, { id: 'B' }), ex(5, { id: 'A' })])
  assert.deepEqual(l.trades.map((t) => t.open.id), ['A', 'B'])
  assert.equal(l.trades[0].bookedAt, 5)
  assert.equal(l.balance, 100 + 20)
})

test('ledger without any reset: currency null, start 0, balance 0', () => {
  assert.deepEqual(ledger([]), { currency: null, start: 0, balance: 0, trades: [] })
})

const viaJson = (l: unknown) => parsePracticeLine(JSON.parse(JSON.stringify(l)))
const withCtx = (ctx: unknown) => ({ v: 1, at: 1, open: { ...open(), ctx } })
const pid = Object.keys(PATTERN_LEN)[0] as PatternId

test('parsePracticeLine keeps a valid ctx', () => {
  const ctx = { round: 1, patterns: [pid], fc: 'up', trend: 'down' }
  assert.deepEqual((viaJson(withCtx(ctx)) as { open: OpenRec }).open.ctx, ctx)
})

test('parsePracticeLine drops unknown pattern ids and keeps the line', () => {
  const l = viaJson(withCtx({ round: 1, patterns: [pid, 'nope'] })) as { open: OpenRec }
  assert.deepEqual(l.open.ctx?.patterns, [pid])
})

test('parsePracticeLine keeps the open line without a broken ctx', () => {
  for (const ctx of [{ round: 'x' }, 5]) {
    const l = viaJson(withCtx(ctx)) as { open: OpenRec } | null
    assert.ok(l)
    assert.equal(l.open.ctx, undefined)
  }
})

test('parsePracticeLine reads an after line', () => {
  const after = { id: 'a', would: 'target', time: 100, price: 105 }
  const l = { v: 1, at: 1, after }
  assert.deepEqual(viaJson(l), l)
  assert.equal(viaJson({ ...l, after: { id: 'a', would: 'target', time: 100 } }), null)
  assert.equal(viaJson({ ...l, after: { ...after, would: 'x' } }), null)
  assert.equal(viaJson({ ...l, exit: exit() }), null)
})

test('ledger ignores after lines', () => {
  const base = [reset(1, 10000), op(2), ex(3)]
  const after: PracticeLine = { v: 1, at: 4, after: { id: 'A', would: 'stop', time: 5, price: 95 } }
  assert.deepEqual(ledger([...base, after]), ledger(base))
})

test('parsePracticeLine keeps a valid seen and drops a broken one, never the line', () => {
  for (const l of [{ ...op(1), seen: 7200 }, { ...ex(2), seen: 0 }, { v: 1, at: 3, seen: 5, after: { id: 'A', would: 'edge', time: 4, price: 1 } }])
    assert.deepEqual(viaJson(l), l)
  for (const seen of [-1, '5', null, Infinity]) {
    const l = parsePracticeLine({ ...op(1), seen })
    assert.deepEqual(l, op(1))
    assert.equal(l && 'seen' in l, false)
  }
})

const fcRec = { id: 'f1', symbol: 'BTCUSDT', tf: '1h', round: 7, baseTime: 1000, time: 8200, n: 3, dir: true, err: 0.012, naive: 0.02, in80: 2 / 3 }
const fcLine = { v: 1, at: 5, seen: 9000, forecast: fcRec }

test('parsePracticeLine accepts a forecast line', () => {
  assert.deepEqual(parsePracticeLine(fcLine), fcLine)
})

test('parsePracticeLine keeps a forecast chance of 0…1', () => {
  const withUp = { ...fcLine, forecast: { ...fcRec, up: 0.55 } }
  assert.deepEqual(parsePracticeLine(withUp), withUp)
  assert.equal('up' in (parsePracticeLine(fcLine) as { forecast: object }).forecast, false)
})

test('parsePracticeLine rejects broken forecast lines', () => {
  const bad = (f: Record<string, unknown>) => parsePracticeLine({ ...fcLine, forecast: { ...fcRec, ...f } })
  for (const f of [{ n: 0 }, { n: 65 }, { in80: 1.5 }, { err: -0.1 }, { tf: '7m' }, { dir: 'yes' }, { symbol: '' }, { up: 1.2 }, { up: -0.1 }, { up: 'x' }]) assert.equal(bad(f), null)
  assert.equal(parsePracticeLine({ ...fcLine, open: open() }), null)
})

test('ledger ignores forecast lines', () => {
  const l = ledger([reset(1, 1000), fcLine as PracticeLine])
  assert.equal(l.balance, 1000)
  assert.equal(l.trades.length, 0)
})
