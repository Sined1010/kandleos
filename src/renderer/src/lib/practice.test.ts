import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accountChange, advance, orderPreview, atFront, boxLook, boxReach, closeOut, endNotBefore, entryMoved, fixedGrip, movesFilledEntry, openRest, partQty, snapEntry, unitsOf, closeOutLines, exitTrade, fillTrade, fixedBox, immediate, loadReveal, lockedBack, orderBlock, placeOrder,
  live, moneyAfterDeletes, openEndsNotBefore, practiceBox, practiceMoney, practiceOf, reconcile, resetPlan, reveal, settleDeleted, watchAfter,
  spreadPrice, stake, steppedBack, straddles, tradeView,
  type Front, type Money, type PracticeTrade, type Sizing
} from './practice.ts'
import type { BoxDrawing } from './positionBox.ts'
import type { ReplayTab } from './replay.ts'
import { hideFuture, journalTrades } from '../../../shared/journal.ts'
import { ledger, type OpenRec, type PracticeLine } from '../../../shared/practice.ts'
import type { Candle } from '../../../shared/types.ts'

const H = 3600
const NOW = 1_700_000_000_000
const sizing = (o: Partial<Sizing> = {}): Sizing => ({ rate: 1, factor: 1, step: 1, riskPct: 1, fee: 0, spread: 0, currency: 'USD', ...o })
const money = (o: Partial<Money> = {}) => (): Money => ({ balance: 10000, free: 10000, ...o })
const bar = (time: number, open: number, high: number, low: number, close: number): Candle => ({ time, open, high, low, close, volume: 1 })
type Opts = { id?: string; type?: 'long' | 'short'; entry?: number; target?: number; stop?: number; close?: number; until?: number; sizing?: Partial<Sizing> }
const boxOf = (o: Opts = {}): BoxDrawing => {
  const { id = 'b', type = 'long', entry = 100, target = 110, stop = 95, until } = o
  return {
    id,
    type,
    points: [{ time: 0, price: entry }, { time: 0, price: target }, { time: 0, price: stop }, { time: 20 * H, price: entry }],
    ...(until !== undefined && { alarmUntil: until })
  }
}
/** An order placed at the end of the bar before H (front.time = H): a long 100 / 110 / 95 by default. */
const order = (o: Opts = {}): PracticeTrade => placeOrder(boxOf(o), 'AAPL', '1h', { time: H, close: o.close ?? 101 }, sizing(o.sizing))
const run = (t: PracticeTrade, bars: Candle[], m = money()) => advance(t, bars, '1h', undefined, m, NOW)
/** A long filled at 100 in the bar at H (touch), nothing else reached. */
const opened = (o: Opts = {}) => run(order(o), [bar(H, 101, 102, 99, 101)]).trade

test('orderPreview: units and risk the fill would take now (entry 100, stop 95, 1 % of 10 000)', () => {
  assert.deepEqual(orderPreview(order(), money()()), { qty: 20, risk: 100 })
  // Same as fillTrade at the entry.
  assert.equal(run(order({ close: 99 }), [bar(H, 99, 101, 98, 100)]).trade.fill?.qty, 20)
  // Capped by the free money: the risk is what 10 units lose at the stop, not 2 % of the balance.
  assert.deepEqual(orderPreview(order({ sizing: { riskPct: 2 } }), money({ free: 1000 })()), { qty: 10, risk: 50 })
})

test('placeOrder starts a waiting order at the front', () => {
  const t = order({ stop: 98, close: 97, until: 5 * H })
  assert.equal(t.state, 'waiting')
  assert.equal(t.checkedUntil, H)
  assert.equal(t.lastClose, 97)
  assert.equal(t.until, 5 * H)
  assert.equal(t.sold, 0)
  assert.deepEqual(t.near, { stop: true })
  const u = order({ stop: 98, close: 103 })
  assert.equal(u.until, undefined)
  assert.equal(u.near, undefined)
})

test('immediate: the close within a tenth of the stop distance', () => {
  assert.equal(immediate(order({ close: 100.4 })), true)
  assert.equal(immediate(order({ close: 101 })), false)
})

test('a waiting long fills when a bar touches the entry', () => {
  const { trade, lines } = run(order(), [bar(H, 101, 102, 99, 101.5)])
  assert.equal(trade.state, 'open')
  assert.equal(trade.fill?.price, 100)
  assert.equal(trade.fill?.qty, 20) // risk 100 / 5 per unit
  assert.equal(trade.fill?.stop, 95)
  assert.equal(trade.fill?.time, H)
  assert.equal(lines.length, 1)
  assert.deepEqual(lines[0], { v: 1, at: NOW, open: trade.fill })
  assert.equal(trade.checkedUntil, 2 * H)
  assert.equal(trade.lastClose, 101.5)
})

test('a gap over the entry fills at the open', () => {
  const { trade } = run(order({ close: 98 }), [bar(H, 101, 101.5, 100.5, 101)])
  assert.equal(trade.fill?.price, 101)
})

test('in the entry bar only the stop counts', () => {
  const target = run(order(), [bar(H, 101, 111, 99, 105)])
  assert.equal(target.trade.state, 'open')
  assert.equal(target.lines.length, 1)
  const stop = run(order(), [bar(H, 101, 102, 94, 96)])
  assert.equal(stop.trade.state, 'closed')
  assert.equal(stop.trade.outcome, 'stop')
  assert.equal(stop.lines.length, 2)
  assert.ok('exit' in stop.lines[1] && stop.lines[1].exit.price === 95)
  // The stop lies between the drawing price and the entry: crossed on the way up, it does not count in the entry bar.
  const near = run(order({ stop: 98, close: 97 }), [bar(H, 97.5, 101, 97, 99)])
  assert.equal(near.trade.state, 'open')
  assert.equal(near.lines.length, 1)
})

test('stop and target in one bar: the stop wins', () => {
  const { trade, lines } = run(opened(), [bar(2 * H, 100, 111, 94, 100)])
  assert.equal(trade.outcome, 'stop')
  assert.ok('exit' in lines[0] && lines[0].exit.price === 95 && lines[0].exit.time === 2 * H)
})

test('a gap through the stop exits at the open', () => {
  const stop = run(opened(), [bar(2 * H, 93, 94, 92, 93)])
  assert.ok('exit' in stop.lines[0] && stop.lines[0].exit.price === 93 && stop.lines[0].exit.reason === 'stop')
  const target = run(opened(), [bar(2 * H, 112, 113, 111, 112)])
  assert.ok('exit' in target.lines[0] && target.lines[0].exit.price === 112 && target.lines[0].exit.reason === 'target')
  // A short mirrored: entry 100, target 90, stop 105, opening at 107 above the stop.
  const short = run(order({ type: 'short', target: 90, stop: 105, close: 99 }), [bar(H, 99, 101, 98, 99), bar(2 * H, 107, 108, 106, 107)])
  assert.equal(short.trade.outcome, 'stop')
  assert.ok('exit' in short.lines[1] && short.lines[1].exit.price === 107)
})

test('bars starting before checkedUntil are never counted', () => {
  const first = run(order(), [bar(H, 101, 102, 99, 101.5)])
  const again = run(first.trade, [bar(H, 101, 102, 94, 96)])
  assert.equal(again.trade, first.trade)
  assert.deepEqual(again.lines, [])
  // A bigger bar starting before checkedUntil, touching the entry: ignored.
  const t = order()
  const big = advance(t, [bar(0, 101, 102, 99, 101)], '4h', undefined, money(), NOW)
  assert.equal(big.trade, t)
  assert.deepEqual(big.lines, [])
})

test('the end: an open trade exits at the close of the bar reaching until; a waiting order is cancelled without a line', () => {
  const { trade, lines } = run(order({ until: 3 * H }), [bar(H, 101, 102, 99, 101), bar(2 * H, 101, 104, 100.5, 103), bar(3 * H, 103, 120, 80, 100)])
  assert.equal(trade.state, 'closed')
  assert.equal(trade.outcome, 'edge')
  assert.equal(lines.length, 2)
  assert.ok('exit' in lines[1] && lines[1].exit.price === 103 && lines[1].exit.qty === 20)
  assert.equal(trade.checkedUntil, 3 * H)
  const waiting = run(order({ until: 2 * H }), [bar(H, 103, 104, 102, 103), bar(2 * H, 103, 104, 99, 100)])
  assert.equal(waiting.trade.state, 'cancelled')
  assert.deepEqual(waiting.lines, [])
})

test('spread worsens fills only', () => {
  // The low touches the entry exactly and the high the target exactly: both still trigger.
  const { trade, lines } = run(order({ sizing: { spread: 0.2 } }), [bar(H, 101, 102, 100, 101), bar(2 * H, 105, 110, 104, 109)])
  assert.equal(trade.fill?.price, spreadPrice(100, true, 0.2))
  assert.ok(Math.abs(trade.fill!.price - 100.1) < 1e-9)
  assert.equal(trade.fill?.qty, 20) // sized on the planned risk 100 / 5, the spread only moves the price
  assert.equal(trade.outcome, 'target')
  assert.ok('exit' in lines[1] && Math.abs(lines[1].exit.price - 110 * 0.999) < 1e-9)
  assert.equal(spreadPrice(100, false, 0.2), 100 * (1 - 0.2 / 200))
})

test('fees: one per fill', () => {
  const { trade, lines } = run(order({ sizing: { fee: 2 } }), [bar(H, 101, 102, 99, 101), bar(2 * H, 100, 101, 94, 95)])
  assert.equal(trade.fill?.qty, 19) // (100 - 2 × 2) / 5
  assert.ok('open' in lines[0] && lines[0].open.fee === 2)
  assert.ok('exit' in lines[1] && lines[1].exit.fee === 2)
})

test('zero quantity cancels the order without a line', () => {
  const { trade, lines } = run(order({ sizing: { riskPct: 0.01 } }), [bar(H, 101, 102, 99, 101)])
  assert.equal(trade.state, 'cancelled')
  assert.equal(trade.zero, true)
  assert.deepEqual(lines, [])
})

test('cap limits the stake to the free money', () => {
  const { trade } = run(order(), [bar(H, 101, 102, 99, 101)], money({ free: 500 }))
  assert.equal(trade.fill?.qty, 5)
})

test('exitTrade sells part: sold grows, the rest stays open; selling the rest closes', () => {
  const t = opened()
  const part = exitTrade(t, 5, 105, 2 * H, 'manual', NOW)
  assert.equal(part.trade.state, 'open')
  assert.equal(part.trade.sold, 5)
  assert.equal(stake(part.trade), 15 * 100)
  assert.deepEqual(part.lines, [{ v: 1, at: NOW, exit: { id: 'b', time: 2 * H, price: 105, qty: 5, fee: 0, reason: 'manual' } }])
  const rest = exitTrade(part.trade, 100, 106, 3 * H, 'manual', NOW)
  assert.equal(rest.trade.state, 'closed')
  assert.equal(rest.trade.outcome, 'manual')
  assert.ok('exit' in rest.lines[0] && rest.lines[0].exit.qty === 15)
  assert.equal(stake(rest.trade), 0)
  assert.deepEqual(exitTrade(rest.trade, 1, 106, 3 * H, 'manual', NOW).lines, [])
  // Fractions: 0.3 − 0.1 leaves no float remainder that keeps the trade open.
  const f = fillTrade(order({ sizing: { step: 0.001 } }), 100, H, money({ free: 30 + 0.0001 })(), NOW).trade
  assert.equal(f.fill?.qty, 0.3)
  const a = exitTrade(f, 0.1, 100, 2 * H, 'manual', NOW).trade
  const b = exitTrade(a, 0.2, 100, 2 * H, 'manual', NOW).trade
  assert.equal(b.state, 'closed')
  assert.equal(b.sold, 0.3)
  // 0.01 − 0.001 is 0.009000000000000001: selling 0.009 must still close.
  const g = fillTrade(order({ sizing: { step: 0.001 } }), 100, H, money({ free: 1 + 0.0001 })(), NOW).trade
  assert.equal(g.fill?.qty, 0.01)
  const h = exitTrade(exitTrade(g, 0.001, 100, 2 * H, 'manual', NOW).trade, 0.009, 100, 2 * H, 'manual', NOW).trade
  assert.equal(h.state, 'closed')
  assert.equal(h.sold, 0.01)
})

test('a bar starting after until ends the trade before any check', () => {
  // Open, then the next bar starts after until (a closed market): exit at the last close, at until, no stop hit.
  const open = run(order({ until: 3 * H }), [bar(H, 101, 102, 99, 101), bar(5 * H, 93, 94, 80, 90)])
  assert.equal(open.trade.outcome, 'edge')
  assert.equal(open.lines.length, 2)
  assert.deepEqual(open.lines[1], { v: 1, at: NOW, exit: { id: 'b', time: 3 * H, price: 101, qty: 20, fee: 0, reason: 'edge' } })
  // Waiting: that bar would touch the entry, but the order lapses without a line.
  const waiting = run(order({ until: 3 * H }), [bar(5 * H, 101, 102, 99, 101)])
  assert.equal(waiting.trade.state, 'cancelled')
  assert.deepEqual(waiting.lines, [])
})

test('the size comes from the planned risk, not from a gap fill next to the stop', () => {
  // A long 100 / 95 gapping down from 101 to 95.5: filled at 95.5, sized on 5 per unit (not 0.5).
  const { trade } = run(order(), [bar(H, 95.5, 96, 95.2, 95.8)])
  assert.equal(trade.fill?.price, 95.5)
  assert.equal(trade.fill?.qty, 20)
  assert.equal(trade.state, 'open')
})

test('a short buys back above the price with the spread', () => {
  const t = fillTrade(order({ type: 'short', target: 90, stop: 105, sizing: { spread: 1 } }), 100, H, money()(), NOW).trade
  assert.equal(t.fill?.price, 99.5)
  const { lines } = exitTrade(t, 1, 100, 2 * H, 'manual', NOW)
  assert.ok('exit' in lines[0] && Math.abs(lines[0].exit.price - 100.5) < 1e-9)
})

test('closeOut: open → exit at front.close with reason; waiting → cancelled, no line', () => {
  const { trade, lines } = closeOut(opened(), { time: 5 * H, close: 104 }, 'replayEnd', NOW)
  assert.equal(trade.state, 'closed')
  assert.equal(trade.outcome, 'replayEnd')
  assert.deepEqual(lines, [{ v: 1, at: NOW, exit: { id: 'b', time: 5 * H, price: 104, qty: 20, fee: 0, reason: 'replayEnd' } }])
  const w = closeOut(order(), { time: 5 * H, close: 104 }, 'delete', NOW)
  assert.equal(w.trade.state, 'cancelled')
  assert.deepEqual(w.lines, [])
})

const tab = (trades: PracticeTrade[], drawings: BoxDrawing[], front: Front = { time: 2 * H, close: 104 }, back?: true): ReplayTab => ({
  symbol: 'AAPL', time: front.time, start: front.time, currency: 'USD', drawings, front, trades, round: 1, ...(back && { back })
})
const RESET: PracticeLine = { v: 1, at: 1, reset: { id: 'r', start: 10000, currency: 'USD' } }

test('closeOutLines books each open trade once and drops waiting orders', () => {
  const closed = closeOut(opened({ id: 'c' }), { time: 2 * H, close: 103 }, 'replayEnd', NOW).trade
  const r = tab([opened({ id: 'a' }), order({ id: 'w' }), closed], [boxOf({ id: 'a' }), boxOf({ id: 'w' })])
  assert.deepEqual(closeOutLines(r, NOW), [{ v: 1, at: NOW, exit: { id: 'a', time: 2 * H, price: 104, qty: 20, fee: 0, reason: 'replayEnd' } }])
})

test('reconcile: a vanished box books nothing yet; undo before the next bar brings the very same trade back', () => {
  const a = opened({ id: 'a' })
  const w = order({ id: 'w' })
  const gone = reconcile(tab([a, w], []), money(), NOW)
  assert.deepEqual(gone.trades, [a, w])
  assert.deepEqual(gone.lines, [])
  // Undo: open and waiting as before, no line.
  const back = reconcile(tab(gone.trades, [boxOf({ id: 'a' }), boxOf({ id: 'w' })]), money(), NOW)
  assert.deepEqual(back.trades, [a, w])
  assert.deepEqual(back.lines, [])
})

test('reveal: a box deleted before the bar is booked as delete at the old front first, never run through the bar', () => {
  const a = opened({ id: 'a' })
  // The waiting order would fill in this bar (low 99 < entry 100) if it still ran.
  const r = tab([a, order({ id: 'w' }), opened({ id: 'k' })], [boxOf({ id: 'k' })])
  const res = reveal(r, bar(2 * H, 104, 106, 99, 105), '1h', () => money()(), NOW)
  assert.deepEqual(res?.tab.trades.map((t) => [t.id, t.state, t.outcome]), [['a', 'closed', 'delete'], ['w', 'cancelled', undefined], ['k', 'open', undefined]])
  // Booked at the old front (time 2H, close 104), seen there as booked by hand, not at the new front.
  assert.deepEqual(res?.lines, [{ v: 1, at: NOW, seen: 2 * H, exit: { id: 'a', time: 2 * H, price: 104, qty: 20, fee: 0, reason: 'delete' } }])
  // Restored after that bar: stays closed / lapsed.
  const late = reconcile(tab(res!.tab.trades, [boxOf({ id: 'a' }), boxOf({ id: 'w' }), boxOf({ id: 'k' })], res!.tab.front), money(), NOW)
  assert.deepEqual(late.trades, res!.tab.trades)
  assert.deepEqual(late.lines, [])
})

test('live / moneyAfterDeletes: a deleted box no longer plays and its money is free at once, as if booked', () => {
  const a = opened({ id: 'a' })
  const r = tab([a, opened({ id: 'k' }), order({ id: 'w' })], [boxOf({ id: 'k' })])
  assert.deepEqual(r.trades.map((t) => live(r, t)), [false, true, false])
  const kept = tab([opened({ id: 'k' })], [boxOf({ id: 'k' })])
  const lines = closeOut(a, r.front, 'delete', NOW).lines
  // Same money as the delete booked now: the result of 'a' in the balance, only 'k' bound.
  assert.deepEqual(moneyAfterDeletes([RESET], [r], NOW), practiceMoney([RESET, ...lines], kept.trades))
  assert.deepEqual(settleDeleted(kept, NOW), { trades: kept.trades, lines: [] })
})

test('reveal: money freed by a deleted box goes to an order filling in the same bar', () => {
  // 50 % risk wants 1000 units; 'a' took all 10 000 (100 units at 100), so 'b' could fill only with that money back.
  const big = { riskPct: 50 }
  const ra = run(order({ id: 'a', sizing: big }), [bar(H, 101, 102, 99, 101)])
  assert.equal(ra.trade.fill?.qty, 100)
  const r = tab([ra.trade, order({ id: 'b', sizing: big })], [boxOf({ id: 'b' })])
  const res = reveal(r, bar(2 * H, 104, 106, 99, 105), '1h', (pending, trades) => practiceMoney([RESET, ...ra.lines, ...pending], trades), NOW)
  assert.equal(res?.tab.trades[0].outcome, 'delete')
  // Sold at 104: 10 400 free, 104 units at the entry 100.
  assert.equal(res?.tab.trades[1].state, 'open')
  assert.equal(res?.tab.trades[1].fill?.qty, 104)
})

test('resetPlan: deleted trades of every tab booked first; refused while a boxed trade runs; same object when nothing changes', () => {
  const one = tab([opened({ id: 'a' }), order({ id: 'w' })], [])
  const two = tab([closeOut(opened({ id: 'c' }), { time: 2 * H, close: 103 }, 'replayEnd', NOW).trade], [])
  const plan = resetPlan({ one, two }, NOW)
  assert.deepEqual(plan?.lines, [{ v: 1, at: NOW, seen: 2 * H, exit: { id: 'a', time: 2 * H, price: 104, qty: 20, fee: 0, reason: 'delete' } }])
  assert.deepEqual(plan?.replay.one.trades.map((t) => t.state), ['closed', 'cancelled'])
  assert.equal(plan?.replay.two, two)
  assert.equal(resetPlan({ one, kept: tab([opened({ id: 'k' })], [boxOf({ id: 'k' })]) }, NOW), null)
  const calm = { two }
  assert.equal(resetPlan(calm, NOW)?.replay, calm)
})

test('closeOutLines: a deleted open box (not undone) is booked as delete, a kept one as replayEnd', () => {
  const r = tab([opened({ id: 'a' }), opened({ id: 'k' })], [boxOf({ id: 'k' })])
  assert.deepEqual(closeOutLines(r, NOW).map((l) => 'exit' in l && [l.exit.id, l.exit.reason]), [['a', 'delete'], ['k', 'replayEnd']])
})

test('openEndsNotBefore: only an open trade box end is moved out to the front; the same tab when none moves', () => {
  const front = { time: 4 * H, close: 104 }
  const r = tab([opened({ id: 'a' }), order({ id: 'w' })], [boxOf({ id: 'a', until: 2 * H }), boxOf({ id: 'w', until: 2 * H }), boxOf({ id: 'x', until: 2 * H })], front)
  const out = openEndsNotBefore(r)
  assert.equal(out.drawings[0].alarmUntil, 4 * H)
  assert.equal(out.drawings[1], r.drawings[1])
  assert.equal(out.drawings[2], r.drawings[2])
  assert.equal(reconcile(out, money(), NOW).trades[0].until, 4 * H)
  const fine = tab([opened({ id: 'a' })], [boxOf({ id: 'a', until: 9 * H }), boxOf({ id: 'b' })], front)
  assert.equal(openEndsNotBefore(fine), fine)
})

test('reconcile: a moved waiting box is placed again from the front (checkedUntil = front.time)', () => {
  const w = order({ id: 'w' })
  const front = { time: 3 * H, close: 104 }
  // Unchanged: the very same trade.
  assert.equal(reconcile(tab([w], [boxOf({ id: 'w' })], front), money(), NOW).trades[0], w)
  const moved = reconcile(tab([w], [boxOf({ id: 'w', entry: 98, target: 108, stop: 93 })], front), money(), NOW)
  assert.deepEqual(moved.lines, [])
  assert.equal(moved.trades[0].state, 'waiting')
  assert.equal(moved.trades[0].entry, 98)
  assert.equal(moved.trades[0].checkedUntil, 3 * H)
  assert.equal(moved.trades[0].lastClose, 104)
  // Moved onto the front's close: fills at once.
  const now = reconcile(tab([w], [boxOf({ id: 'w', entry: 104, target: 114, stop: 99 })], front), money(), NOW)
  assert.equal(now.trades[0].state, 'open')
  assert.equal(now.trades[0].fill?.price, 104)
  assert.equal(now.trades[0].fill?.time, 3 * H)
  assert.equal(now.lines.length, 1)
})

test('reconcile: an open box takes target/stop/until from the drawing, entry and qty stay', () => {
  const a = opened({ id: 'a' })
  const { trades, lines } = reconcile(tab([a], [boxOf({ id: 'a', entry: 102, target: 120, stop: 99, until: 9 * H })]), money(), NOW)
  assert.deepEqual(lines, [])
  assert.equal(trades[0].target, 120)
  assert.equal(trades[0].stop, 99)
  assert.equal(trades[0].until, 9 * H)
  assert.equal(trades[0].entry, 100)
  assert.equal(trades[0].fill, a.fill)
})

test('reconcile: a restored box of a closed trade stays closed, one without a trade stays a drawing', () => {
  const c = closeOut(opened({ id: 'c' }), { time: 2 * H, close: 103 }, 'delete', NOW).trade
  const { trades, lines } = reconcile(tab([c], [boxOf({ id: 'c' }), boxOf({ id: 'x' })]), money(), NOW)
  assert.deepEqual(trades, [c])
  assert.deepEqual(lines, [])
})

const READY = { kind: 'ready' } as const
test('orderBlock', () => {
  const r = tab([], [])
  assert.ok(orderBlock({ ...r, back: true }, true, READY, null, 'EUR'))
  assert.ok(orderBlock(r, true, READY, 'USD', 'EUR'))
  assert.equal(orderBlock(r, true, READY, 'EUR', 'EUR'), null)
  assert.equal(orderBlock(r, true, READY, null, 'EUR'), null)
  // A start before the loaded bars has no close yet.
  assert.ok(orderBlock(tab([], [], { time: H, close: NaN }), true, READY, null, 'EUR'))
})

test('orderBlock names why the position calculator is not ready', () => {
  const r = tab([], [])
  assert.equal(orderBlock(r, true, { kind: 'off' }, null, 'EUR'), 'Für Übungs-Trades Kontogröße im Positionsrechner eintragen')
  assert.equal(orderBlock(r, true, { kind: 'blocked', reason: 'notTradable' }, null, 'EUR'), 'Kein direkt kaufbarer Wert')
  assert.equal(orderBlock(r, true, { kind: 'blocked', reason: 'unknown' }, null, 'EUR'), 'Währung des Werts unbekannt')
  assert.equal(orderBlock(r, true, { kind: 'noRate' }, null, 'EUR'), 'Umrechnungskurs fehlt – im Positionsrechner eintragen')
})

test('orderBlock: not loaded → text (never a reset line before the file is loaded)', () => {
  assert.ok(orderBlock(tab([], []), false, READY, null, 'EUR'))
})

test('steppedBack: back set → true; after revealing a new bar → false', () => {
  const r = tab([], [], { time: 2 * H, close: 104 }, true)
  assert.equal(steppedBack(r), true)
  const m = () => money()()
  // A bar before the front changes nothing.
  assert.equal(reveal(r, bar(0, 1, 1, 1, 1), '1h', m, NOW), null)
  // Forward onto the front bar again: no longer back, nothing run twice.
  const again = reveal(r, bar(H, 1, 1, 1, 1), '1h', m, NOW)
  assert.equal(again && steppedBack(again.tab), false)
  assert.deepEqual(again?.tab.front, r.front)
  const next = reveal(r, bar(2 * H, 104, 106, 103, 105), '1h', m, NOW)
  assert.equal(next && steppedBack(next.tab), false)
  assert.deepEqual(next?.tab.front, { time: 3 * H, close: 105 })
  // Not back and the front bar again: nothing to do.
  assert.equal(reveal(tab([], []), bar(H, 1, 1, 1, 1), '1h', m, NOW), null)
})

test('reveal: two orders filling in one bar share the free money (no leverage)', () => {
  // 50 % risk on 5 per unit would buy 1000 units; the free 10000 caps the first at 100, the second gets nothing.
  const big = { riskPct: 50 }
  const r = tab([order({ id: 'a', sizing: big }), order({ id: 'b', sizing: big })], [boxOf({ id: 'a' }), boxOf({ id: 'b' })], { time: H, close: 101 })
  const res = reveal(r, bar(H, 101, 102, 99, 101), '1h', (pending, trades) => practiceMoney([RESET, ...pending], trades), NOW)
  assert.equal(res?.tab.trades[0].fill?.qty, 100)
  assert.equal(res?.tab.trades[1].state, 'cancelled')
  assert.equal(res?.lines.length, 1)
  assert.deepEqual(res?.tab.front, { time: 2 * H, close: 101 })
})

test('practiceMoney: balance from the ledger, free minus the open stakes', () => {
  const a = opened({ id: 'a', sizing: { fee: 1 } })
  const m = practiceMoney([RESET, { v: 1, at: 2, open: a.fill! }], [a, order({ id: 'w' })])
  assert.deepEqual(m, { balance: 9999, free: 9999 - a.fill!.qty * 100 })
})

test('tradeView: booked result plus the open rest at the front close; aborted when gone from memory', () => {
  const fill: OpenRec = {
    id: 'a', symbol: 'AAPL', tf: '1h', type: 'long', time: H, price: 100, qty: 10, stop: 95, target: 110,
    fee: 1, spread: 0, rate: 1, factor: 1, currency: 'USD'
  }
  const booked = ledger([RESET, { v: 1, at: 2, open: fill }]).trades[0]
  const live: PracticeTrade = { ...order({ id: 'a' }), state: 'open', fill }
  const front = { time: 3 * H, close: 103 }
  const v = tradeView(booked, live, front)
  // −1 entry fee, +30 on the rest, −1 exit fee: as selling it all would book it.
  assert.equal(v.result, 28)
  assert.ok(Math.abs(v.r - 28 / 50) < 1e-9)
  assert.equal(v.state, 'open')
  assert.equal(tradeView(booked, undefined, front).state, 'aborted')
  assert.equal(tradeView(booked, undefined, front).result, -1)
  const done = ledger([RESET, { v: 1, at: 2, open: fill }, { v: 1, at: 3, exit: { id: 'a', time: 2 * H, price: 105, qty: 10, fee: 1, reason: 'manual' } }]).trades[0]
  assert.deepEqual(tradeView(done, undefined, front), { result: 48, r: 48 / 50, state: 'closed' })
  assert.deepEqual(tradeView(undefined, order({ id: 'w' }), front), { result: 0, r: 0, state: 'waiting' })
})

test('an order filled at once at the front exits at its target in the next revealed bar', () => {
  // As the store does it: drawn on the front's close, filled at front.time, then the bar starting there.
  const front = { time: H, close: 100 }
  const t = placeOrder(boxOf({ id: 'i' }), 'AAPL', '1h', front, sizing())
  assert.equal(immediate(t), true)
  const filled = fillTrade(t, t.lastClose, front.time, money()(), NOW).trade
  const res = reveal(tab([filled], [boxOf({ id: 'i' })], front), bar(H, 100, 111, 99.5, 110.5), '1h', () => money()(), NOW)
  assert.equal(res?.tab.trades[0].state, 'closed')
  assert.equal(res?.tab.trades[0].outcome, 'target')
  assert.ok(res && 'exit' in res.lines[0] && res.lines[0].exit.price === 110)
})

test('reconcile: a waiting box moved onto the front close while stepped back stays waiting', () => {
  const w = order({ id: 'w' })
  const r = tab([w], [boxOf({ id: 'w', entry: 104, target: 114, stop: 99 })], { time: 3 * H, close: 104 }, true)
  const { trades, lines } = reconcile(r, money(), NOW)
  assert.equal(trades[0].state, 'waiting')
  assert.equal(trades[0].entry, 104)
  assert.deepEqual(lines, [])
})

test('straddles: only a bar starting before the front and ending after it', () => {
  const b = (time: number) => bar(time, 100, 101, 99, 100)
  assert.equal(straddles(b(2 * H), 3 * H, '2h'), true)
  assert.equal(straddles(b(H), 3 * H, '2h'), false) // ends at the front
  assert.equal(straddles(b(3 * H), 3 * H, '2h'), false) // starts at the front
})

test('loadReveal: empty front, smaller size past the front, straddle cut only with running trades', () => {
  const b = (time: number) => bar(time, 100, 101, 99, 100)
  const times = (r: { reveal: Candle[] }) => r.reveal.map((x) => x.time / H)
  // Date start before the loaded bars: only the last shown bar sets the front.
  const empty = loadReveal([b(0), b(H), b(2 * H)], 0, '1h', undefined, false)
  assert.deepEqual([times(empty), empty.keep], [[2], 3])
  // Smaller size after a date start: the bars ending after the front, in order; the one ending at it is not.
  const small = loadReveal([0, 1, 2, 3, 4].map((i) => b(i * H)), 2 * H, '1h', undefined, true)
  assert.deepEqual([times(small), small.keep], [[2, 3, 4], 5])
  // Larger size: the bar over the front and all after it stay ahead while trades run.
  const big = [b(0), b(2 * H), b(4 * H)]
  const cut = loadReveal(big, 3 * H, '2h', undefined, true)
  assert.deepEqual([times(cut), cut.keep], [[], 1])
  const free = loadReveal(big, 3 * H, '2h', undefined, false)
  assert.deepEqual([times(free), free.keep], [[2, 4], 3])
})

test('practiceBox: no end; drawn at the front close it moves its entry (and right edge price) there', () => {
  const far = practiceBox(boxOf({ until: 9 * H }), { time: H, close: 101 })
  assert.equal(far.alarmUntil, undefined)
  assert.deepEqual(far.points, boxOf().points)
  const near = practiceBox(boxOf({ until: 9 * H }), { time: H, close: 100.4 })
  assert.equal(near.alarmUntil, undefined)
  assert.deepEqual(near.points.map((p) => p.price), [100.4, 110, 95, 100.4])
  assert.equal(immediate(placeOrder(near, 'AAPL', '1h', { time: H, close: 100.4 }, sizing())), true)
})

test('lockedBack: only stepped back and only for boxes with a trade in this tab', () => {
  const r = tab([order({ id: 'a' })], [boxOf({ id: 'a' }), boxOf({ id: 'x' })])
  assert.equal(lockedBack(r, ['a']), false)
  assert.equal(lockedBack({ ...r, back: true }, ['a']), true)
  assert.equal(lockedBack({ ...r, back: true }, ['x']), false)
  assert.equal(lockedBack({ ...r, back: true }, []), false)
})

test('practiceOf / fixedBox: plain drawing, waiting, open, closed, booked only', () => {
  const o = opened({ id: 'o' })
  const r = tab([order({ id: 'w' }), o], [])
  const booked = ledger([RESET, { v: 1, at: 2, open: { ...o.fill!, id: 'gone' } }]).trades
  assert.equal(practiceOf('x', r, booked), null)
  assert.equal(fixedBox(null), false)
  assert.equal(fixedBox(practiceOf('w', r, booked)), false)
  assert.equal(fixedBox(practiceOf('o', r, booked)), true)
  assert.equal(fixedBox({ live: { ...o, state: 'closed' } }), true)
  assert.equal(fixedBox({ live: { ...o, state: 'cancelled' } }), false)
  const p = practiceOf('gone', r, booked)
  assert.equal(p?.live, undefined)
  assert.equal(p?.booked?.open.id, 'gone')
  assert.equal(fixedBox(p), true)
})

test('accountChange: since the last reset; none yet → the calculator account at 0 %; start 0 → 0 %', () => {
  assert.deepEqual(accountChange(ledger([]), 5000), { balance: 5000, pct: 0 })
  assert.deepEqual(accountChange(ledger([]), null), { balance: 0, pct: 0 })
  const fill: OpenRec = {
    id: 'a', symbol: 'AAPL', tf: '1h', type: 'long', time: H, price: 100, qty: 10, stop: 95, target: 110,
    fee: 0, spread: 0, rate: 1, factor: 1, currency: 'USD'
  }
  const won = ledger([RESET, { v: 1, at: 2, open: fill }, { v: 1, at: 3, exit: { id: 'a', time: 2 * H, price: 128, qty: 10, fee: 0, reason: 'target' } }])
  const c = accountChange(won, 5000)
  assert.equal(c.balance, 10280)
  assert.ok(Math.abs(c.pct - 2.8) < 1e-9)
  assert.deepEqual(accountChange(ledger([{ v: 1, at: 1, reset: { id: 'z', start: 0, currency: 'USD' } }]), 5000), { balance: 0, pct: 0 })
})

test('boxReach: running to the front, closed to its last exit, lapsed to where it was checked', () => {
  const front = { time: 9 * H, close: 104 }
  assert.equal(boxReach({ live: order({ id: 'w' }) }, front, 0), 9 * H)
  const o = opened({ id: 'o' })
  assert.equal(boxReach({ live: o }, front, 0), 9 * H)
  const c = closeOut(o, { time: 3 * H, close: 103 }, 'delete', NOW)
  const booked = ledger([RESET, { v: 1, at: 2, open: o.fill! }, ...c.lines]).trades[0]
  assert.equal(boxReach({ live: c.trade, booked }, front, 0), 3 * H)
  const lapsed = run(order({ until: 2 * H }), [bar(H, 103, 104, 102, 103)]).trade
  assert.equal(lapsed.state, 'cancelled')
  assert.equal(lapsed.zero, undefined)
  assert.equal(boxReach({ live: lapsed }, front, 0), 2 * H)
})

test('entryMoved / movesFilledEntry: only the entry of an open or closed trade is locked; target, stop, end, delete pass', () => {
  const b = boxOf({ id: 'o' })
  const moved = { ...b, points: [{ time: 0, price: 101 }, ...b.points.slice(1)] }
  const later = { ...b, points: [{ time: H, price: 100 }, ...b.points.slice(1)] }
  assert.equal(entryMoved(b, moved), true)
  assert.equal(entryMoved(b, later), true)
  assert.equal(entryMoved(b, boxOf({ id: 'o', target: 120, stop: 90, until: 9 * H })), false)
  assert.equal(entryMoved(b, undefined), false)
  assert.equal(entryMoved(undefined, b), false)
  const o = opened({ id: 'o' })
  const r = tab([o, order({ id: 'w' })], [b, boxOf({ id: 'w' })])
  assert.equal(movesFilledEntry(r, [moved, boxOf({ id: 'w' })]), true)
  assert.equal(movesFilledEntry({ ...r, trades: [{ ...o, state: 'closed' }] }, [moved]), true)
  assert.equal(movesFilledEntry(r, [boxOf({ id: 'o', target: 120 }), { ...boxOf({ id: 'w' }), points: moved.points }]), false)
  assert.equal(movesFilledEntry(r, []), false)
})

test('snapEntry keeps the end; endNotBefore moves a passed end out to the front, no end stays none', () => {
  const b = boxOf({ until: 9 * H })
  assert.equal(snapEntry(b, { time: H, close: 101 }), b)
  const s = snapEntry(b, { time: H, close: 99.7 })
  assert.equal(s.alarmUntil, 9 * H)
  assert.equal(s.points[0].price, 99.7)
  assert.equal(endNotBefore(b, 5 * H), b)
  const e = endNotBefore(b, 12 * H)
  assert.equal(e.alarmUntil, 12 * H)
  assert.equal(e.points[3].time, 12 * H)
  assert.equal(e.points[0], b.points[0])
  assert.equal(endNotBefore(boxOf(), 12 * H).alarmUntil, undefined)
})

test('unitsOf / openRest / boxLook', () => {
  const o = opened({ id: 'o' })
  const q = o.fill!.qty
  assert.equal(unitsOf({ live: order({ id: 'w' }) }), undefined)
  assert.equal(unitsOf({ live: { ...o, sold: 3 } }), q - 3)
  assert.equal(openRest({ ...o, sold: 3 }), q - 3)
  assert.equal(openRest(undefined), 0)
  assert.equal(unitsOf({ live: { ...o, sold: q, state: 'closed' } }), q)
  const part = ledger([RESET, { v: 1, at: 2, open: o.fill! }, { v: 1, at: 3, exit: { id: 'o', time: 2 * H, price: 101, qty: 4, fee: 0, reason: 'manual' } }]).trades[0]
  assert.equal(unitsOf({ booked: part }), q - 4)
  const all = ledger([RESET, { v: 1, at: 2, open: o.fill! }, { v: 1, at: 3, exit: { id: 'o', time: 2 * H, price: 101, qty: q, fee: 0, reason: 'manual' } }]).trades[0]
  assert.equal(unitsOf({ booked: all }), q)
  assert.equal(boxLook('open', undefined), 'running')
  assert.equal(boxLook('waiting', undefined), 'idle')
  assert.equal(boxLook('closed', 'target'), 'target')
  assert.equal(boxLook('closed', 'stop'), 'stop')
  assert.equal(boxLook('closed', 'edge'), 'expired')
  assert.equal(boxLook('cancelled', undefined), 'expired')
  assert.equal(boxLook('aborted', undefined), 'expired')
})

test('tradeView: the open result equals what "sell all" at the front books (spread and fee included)', () => {
  const o = opened({ id: 's', sizing: { fee: 2, spread: 1 } })
  const front = { time: 3 * H, close: 104 }
  const before = ledger([RESET, { v: 1, at: 2, open: o.fill! }])
  const shown = tradeView(before.trades[0], o, front).result
  const sold = exitTrade(o, Infinity, front.close, front.time, 'manual', NOW)
  const after = ledger([RESET, { v: 1, at: 2, open: o.fill! }, ...sold.lines])
  assert.ok(Math.abs(shown - after.trades[0].result) < 1e-9)
  const s = opened({ id: 'h', type: 'short', entry: 100, target: 90, stop: 105, sizing: { fee: 2, spread: 1 } })
  assert.equal(s.state, 'open')
  const sb = exitTrade(s, Infinity, front.close, front.time, 'manual', NOW)
  const sl = ledger([RESET, { v: 1, at: 2, open: s.fill! }])
  const sa = ledger([RESET, { v: 1, at: 2, open: s.fill! }, ...sb.lines])
  assert.ok(Math.abs(tradeView(sl.trades[0], s, front).result - sa.trades[0].result) < 1e-9)
})

test('boxReach: from the trade, not the stored edge; never left of the entry', () => {
  const front = { time: 9 * H, close: 104 }
  assert.equal(boxReach({ live: order({ id: 'w' }) }, front, 0), 9 * H)
  assert.equal(boxReach({ live: order({ id: 'w' }) }, front, 12 * H), 12 * H)
  const lapsed = run(order({ until: 2 * H }), [bar(H, 103, 104, 102, 103)]).trade
  assert.equal(boxReach({ live: lapsed }, front, 0), 2 * H)
})

test('boxReach: a running trade reaches at least its stored edge; a lapsed one ignores it', () => {
  const front = { time: 9 * H, close: 104 }
  assert.equal(boxReach({ live: order({ id: 'w' }) }, front, 0, 29 * H), 29 * H)
  assert.equal(boxReach({ live: order({ id: 'w' }) }, front, 0, 5 * H), 9 * H)
  const lapsed = run(order({ until: 2 * H }), [bar(H, 103, 104, 102, 103)]).trade
  assert.equal(boxReach({ live: lapsed }, front, 0, 29 * H), 2 * H)
})

test('partQty: share of the rest, money at the price, rounded down to the step, capped at the rest', () => {
  assert.equal(partQty(7, 50, 'pct', 100, 1, 1, 1), 3)
  assert.equal(partQty(20, 1000, 'money', 100, 1, 1, 1), 10)
  assert.equal(partQty(7, 1000, 'money', 100, 1, 1, 1), 7)
  // Money in account currency: rate (price currency per account unit) and factor (GBp = 100) as in the sizing.
  assert.equal(partQty(100, 1000, 'money', 250, 100, 1.25, 1), 100)
  assert.equal(partQty(1000, 100, 'money', 250, 100, 1.25, 1), 50)
  assert.equal(partQty(0.031, 50, 'pct', 97000, 1, 1, 0.001), 0.015)
  assert.equal(partQty(10, 1.0059, 'qty', 1, 1, 1, 0.001), 1.005)
  // A typed amount on the step stays as typed (1.005 × 1000 is just under 1005 in floats).
  assert.equal(partQty(10, 1.005, 'qty', 1, 1, 1, 0.001), 1.005)
  assert.equal(partQty(7, 7, 'qty', 1, 1, 1, 1), 7)
  assert.equal(partQty(7, 9, 'qty', 1, 1, 1, 1), 7)
  assert.equal(partQty(7, 100, 'pct', 1, 1, 1, 1), 7)
  assert.equal(partQty(7, 0, 'qty', 1, 1, 1, 1), 0)
  assert.equal(partQty(7, -2, 'qty', 1, 1, 1, 1), 0)
  assert.equal(partQty(7, 10, 'pct', 1, 1, 1, 1), 0)
  assert.equal(partQty(7, NaN, 'qty', 1, 1, 1, 1), 0)
})

test('a moved stop past the price exits with the next bar at its open', () => {
  // Open long 100 / stop 95, front close 103; the stop is dragged to 105, above the close (profit side).
  const a = { ...opened({ id: 'a' }), lastClose: 103 }
  const moved = reconcile(tab([a], [boxOf({ id: 'a', stop: 105 })], { time: 2 * H, close: 103 }), money(), NOW).trades[0]
  assert.equal(moved.stop, 105)
  assert.equal(moved.state, 'open')
  const { trade, lines } = run(moved, [bar(2 * H, 102, 104, 101, 103)])
  assert.equal(trade.state, 'closed')
  assert.equal(trade.outcome, 'stop')
  assert.ok('exit' in lines[0] && lines[0].exit.price === 102 && lines[0].exit.time === 2 * H)
  // R stays measured at the original stop.
  assert.equal(trade.fill?.stop, 95)
})

test('fixedGrip: an open trade frees target, stop and end; entry, whole box and closed or booked boxes stay', () => {
  const o = opened({ id: 'o' })
  const open = { live: o }
  assert.deepEqual([0, 1, 2, 3, 'move' as const].map((h) => fixedGrip(open, h)), [true, false, false, false, true])
  assert.deepEqual([1, 2, 3].map((h) => fixedGrip({ live: { ...o, state: 'closed' } }, h)), [true, true, true])
  assert.equal(fixedGrip({ booked: ledger([RESET, { v: 1, at: 2, open: o.fill! }]).trades[0] }, 2), true)
  assert.equal(fixedGrip({ live: order() }, 0), false)
  assert.equal(fixedGrip(null, 'move'), false)
})

test('placeOrder keeps ctx and fillTrade books it', () => {
  const ctx = { round: 7, patterns: ['hammer' as const], fc: 'up' as const }
  const t = placeOrder(boxOf(), 'AAPL', '1h', { time: H, close: 101 }, sizing(), ctx)
  assert.deepEqual(t.ctx, ctx)
  const res = fillTrade(t, 100, H, money()(), NOW)
  assert.deepEqual(res.trade.fill?.ctx, ctx)
  assert.deepEqual((res.lines[0] as { open: OpenRec }).open.ctx, ctx)
  assert.equal(fillTrade(order(), 100, H, money()(), NOW).trade.fill?.ctx, undefined)
})

test('reconcile recaptures ctx when the entry moves', () => {
  const w = placeOrder(boxOf({ id: 'w' }), 'AAPL', '1h', { time: H, close: 101 }, sizing(), { round: 1 })
  const fresh = { round: 1, trend: 'down' as const }
  const moved = reconcile(tab([w], [boxOf({ id: 'w', entry: 98, target: 108, stop: 93 })], { time: 3 * H, close: 104 }), money(), NOW, () => fresh)
  assert.deepEqual(moved.trades[0].ctx, fresh)
})

test('reconcile keeps ctx when only target moves', () => {
  const old = { round: 1, fc: 'up' as const }
  const w = placeOrder(boxOf({ id: 'w' }), 'AAPL', '1h', { time: H, close: 101 }, sizing(), old)
  const res = reconcile(tab([w], [boxOf({ id: 'w', target: 120 })], { time: 3 * H, close: 104 }), money(), NOW, () => ({ round: 1, trend: 'down' }))
  assert.deepEqual(res.trades[0].ctx, old)
  assert.equal(res.trades[0].target, 120)
})

/** Sold completely by hand at 105 in the bar at 2H: closed and watching, checked up to 2H. */
const watching = (o: Opts = {}): PracticeTrade => exitTrade(opened(o), 100, 105, 2 * H, 'manual', NOW).trade
const afterOf = (lines: PracticeLine[]) => lines.flatMap((l) => ('after' in l ? [l.after] : []))
const revealed = (t: PracticeTrade, b: Candle) => reveal(tab([t], [], { time: 2 * H, close: 104 }), b, '1h', () => money()(), NOW)!

test('manual full exit starts watching, a partial one does not', () => {
  assert.equal(watching().watch, true)
  assert.equal(exitTrade(opened(), 5, 105, 2 * H, 'manual', NOW).trade.watch, undefined)
  assert.equal(exitTrade(opened(), 100, 105, 2 * H, 'target', NOW).trade.watch, undefined)
})

test('watch books after target', () => {
  const r = revealed(watching(), bar(2 * H, 104, 112, 103, 111))
  assert.deepEqual(afterOf(r.lines), [{ id: 'b', would: 'target', time: 2 * H, price: 110 }])
  assert.equal(r.tab.trades[0].watch, undefined)
  assert.equal(r.tab.trades[0].state, 'closed')
})

test('watch books after stop (stop wins in the same bar)', () => {
  const r = revealed(watching(), bar(2 * H, 104, 112, 94, 100))
  assert.deepEqual(afterOf(r.lines), [{ id: 'b', would: 'stop', time: 2 * H, price: 95 }])
})

test('watch books edge at the box end', () => {
  const t = watching({ until: 4 * H })
  const a = revealed(t, bar(2 * H, 104, 106, 103, 105))
  assert.deepEqual(afterOf(a.lines), [])
  assert.equal(a.tab.trades[0].checkedUntil, 3 * H)
  const b = reveal({ ...a.tab, front: { time: 3 * H, close: 105 } }, bar(3 * H, 105, 107, 104, 106), '1h', () => money()(), NOW)!
  assert.deepEqual(afterOf(b.lines), [{ id: 'b', would: 'edge', time: 3 * H, price: 106 }])
  // A bar wholly after the end: the edge is at until, at the last close.
  const c = watchAfter(watching({ until: 3 * H }), bar(5 * H, 1, 200, 1, 50), '1h', undefined, NOW)
  assert.deepEqual(afterOf(c.lines), [{ id: 'b', would: 'edge', time: 3 * H, price: 101 }])
  assert.equal(c.trade.watch, undefined)
})

test('watch books nothing before the front reaches it, and once only', () => {
  const t = watching()
  assert.deepEqual(watchAfter(t, bar(H, 104, 112, 94, 100), '1h', undefined, NOW), { trade: t, lines: [] })
  const hit = bar(2 * H, 104, 112, 103, 111)
  const once = revealed(t, hit)
  assert.equal(afterOf(once.lines).length, 1)
  assert.deepEqual(afterOf(reveal(once.tab, hit, '1h', () => money()(), NOW)?.lines ?? []), [])
  // Booked, watch gone: a later bar that would hit again books nothing.
  assert.deepEqual(watchAfter(once.tab.trades[0], bar(3 * H, 104, 112, 94, 100), '1h', undefined, NOW).lines, [])
})

test('a bar straddling the watch point ends the watch without a line', () => {
  const t = watching()
  const r = watchAfter(t, bar(H, 104, 112, 94, 100), '2h', undefined, NOW)
  assert.deepEqual(r.lines, [])
  assert.equal(r.trade.watch, undefined)
  assert.equal(r.trade.state, 'closed')
})

test('closeOutLines books nothing for a watching trade', () => {
  assert.deepEqual(closeOutLines(tab([watching()], []), NOW), [])
})

test('reveal stamps seen (the new front) on every line it books; atFront stamps the record time', () => {
  const k = order({ id: 'k' })
  const a = reveal(tab([k], [boxOf({ id: 'k' })], { time: H, close: 101 }), bar(H, 101, 102, 99, 101), '1h', () => money()(), NOW)!
  assert.deepEqual(a.lines.map((l) => l.seen), [2 * H])
  const b = revealed(watching(), bar(2 * H, 104, 112, 103, 111))
  assert.deepEqual(b.lines.map((l) => l.seen), [3 * H])
  const fill = a.tab.trades[0].fill!
  assert.equal(atFront({ v: 1, at: 1, open: { ...fill, time: 5 * H } }).seen, 5 * H)
  assert.equal(atFront(closeOutLines(tab([opened()], []), NOW)[0]).seen, 2 * H)
  assert.deepEqual(atFront(RESET), RESET)
})

test('two candle sizes: a result booked on a 1h bar stays hidden in a 15m replay until that bar has ended', () => {
  const k = order({ id: 'k' })
  const a = reveal(tab([k], [boxOf({ id: 'k' })], { time: H, close: 101 }), bar(H, 101, 102, 99, 101), '1h', () => money()(), NOW)!
  const b = reveal(a.tab, bar(2 * H, 104, 111, 103, 110.5), '1h', () => money()(), NOW)!
  const exit = b.lines.flatMap((l) => ('exit' in l ? [l.exit] : []))[0]
  assert.equal(exit.reason, 'target')
  assert.equal(exit.time, 2 * H) // the bar start
  const trades = journalTrades([...a.lines, ...b.lines], new Set())
  // Another round on 15m bars: at 2:15 the 1h bar that reached the target has not ended yet.
  assert.equal(hideFuture(trades, { AAPL: 2 * H + 900 }, new Set([2])).hidden, 1)
  assert.equal(hideFuture(trades, { AAPL: 3 * H }, new Set([2])).hidden, 0)
})
