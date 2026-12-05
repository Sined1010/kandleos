import test from 'node:test'
import assert from 'node:assert/strict'
import { boxNumbers, boxState, dragBox, endAgain, newBox, pastHit, positionSize, type BoxDrawing, type SizeInput } from './positionBox.ts'
import type { Alarm } from '../../../shared/alarms.ts'
import type { Candle } from '../../../shared/types.ts'

const close = (a: number, b: number, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)
const box = (type: 'long' | 'short', entry: number, target: number, stop: number): BoxDrawing => ({
  id: 'b',
  type,
  points: [
    { time: 100, price: entry },
    { time: 100, price: target },
    { time: 100, price: stop },
    { time: 200, price: entry }
  ]
})
// Bars with a constant range of 2 and no gaps: ATR = 2.
const bars = (n: number): Candle[] =>
  Array.from({ length: n }, (_, i) => ({ time: i * 60, open: 100, high: 101, low: 99, close: 100, volume: 1 }))

test('boxNumbers: distances, amounts and reward to risk of a long', () => {
  const n = boxNumbers(box('long', 53, 56, 51))
  close(n.targetPct, 5.66)
  close(n.stopPct, -3.77)
  close(n.targetAbs, 3)
  close(n.stopAbs, -2)
  close(n.ratio, 1.5)
})

test('boxNumbers: a short counts the move down as the gain', () => {
  const n = boxNumbers(box('short', 53, 50, 55))
  close(n.targetPct, 5.66)
  close(n.stopPct, -3.77)
  close(n.targetAbs, 3)
  close(n.stopAbs, -2)
  close(n.ratio, 1.5)
})

test('newBox: stop 1 ATR, target 1.5 ATR, right edge and alarm end at rightTime', () => {
  const d = newBox('long', 'x', { time: 60, price: 100 }, bars(30), 9000)
  assert.equal(d.type, 'long')
  close(d.points[2].price, 98)
  close(d.points[1].price, 103)
  assert.equal(d.points[0].time, 60)
  assert.equal(d.points[3].time, 9000)
  assert.equal(d.alarmUntil, 9000)
  const s = newBox('short', 'y', { time: 60, price: 100 }, bars(30), 9000)
  close(s.points[2].price, 102)
  close(s.points[1].price, 97)
})

test('newBox: too few bars for an ATR falls back to stop 2 %, target 3 %', () => {
  const d = newBox('long', 'x', { time: 60, price: 100 }, bars(10), 9000)
  close(d.points[2].price, 98)
  close(d.points[1].price, 103)
  const s = newBox('short', 'x', { time: 60, price: 100 }, bars(10), 9000)
  close(s.points[2].price, 102)
  close(s.points[1].price, 97)
})

const same = (t: number) => t

test('dragBox: the target stays above the entry of a long', () => {
  const d = dragBox(box('long', 53, 56, 51), 1, { time: 150, price: 50 }, same, -6)
  assert.ok(d.points[1].price > 53)
  close(d.points[2].price, 51)
  assert.equal(d.points[1].time, 100)
})

test('dragBox: the stop stays below the entry of a long, above it for a short', () => {
  assert.ok(dragBox(box('long', 53, 56, 51), 2, { time: 150, price: 60 }, same, 9).points[2].price < 53)
  assert.ok(dragBox(box('short', 53, 50, 55), 2, { time: 150, price: 40 }, same, -15).points[2].price > 53)
})

test('dragBox: the right edge moves only in time, never left of the left edge, and sets the alarm end', () => {
  const d = dragBox(box('long', 53, 56, 51), 3, { time: 300, price: 99 }, same, 46)
  assert.equal(d.points[3].time, 300)
  assert.equal(d.points[3].price, 53)
  assert.equal(d.alarmUntil, 300)
  assert.ok(dragBox(box('long', 53, 56, 51), 3, { time: 50, price: 53 }, same, 0).points[3].time > 100)
})

test('dragBox: the entry handle moves the whole box', () => {
  const d = dragBox(box('long', 53, 56, 51), 0, { time: 0, price: 0 }, (t) => t + 10, 1)
  assert.deepEqual(
    d.points.map((p) => [p.time, p.price]),
    [
      [110, 54],
      [110, 57],
      [110, 52],
      [210, 54]
    ]
  )
})

const pairAlarm = (part: string, over: Partial<Alarm> = {}): Alarm => ({
  id: part,
  symbol: 'AAPL',
  op: 'above',
  price: 56,
  createdAt: 1,
  line: { key: 't:AAPL', drawing: 'b', part },
  box: { entry: 53, wait: false },
  ...over
})

test('boxState: from the alarms first, then from the right edge', () => {
  const d = box('long', 53, 56, 51) // right edge at 200
  assert.equal(boxState([pairAlarm('target'), pairAlarm('stop')], d, 150), 'running')
  assert.equal(boxState([pairAlarm('target', { triggeredAt: 120 }), pairAlarm('stop', { cancelledAt: 120 })], d, 150), 'target')
  assert.equal(boxState([pairAlarm('target', { cancelledAt: 120 }), pairAlarm('stop', { triggeredAt: 120 })], d, 150), 'stop')
  assert.equal(boxState([pairAlarm('target', { expiredAt: 200 }), pairAlarm('stop', { expiredAt: 200 })], d, 250), 'expired')
  assert.equal(boxState([], d, 250), 'expired')
  assert.equal(boxState([], d, 150), 'idle')
  // Only the entry alarm: the pair is off, so the edge decides.
  assert.equal(boxState([pairAlarm('entry', { box: undefined })], d, 150), 'idle')
})

test('dragBox: moving the whole box moves its alarm end with the right edge; no end stays none', () => {
  const d = dragBox({ ...box('long', 53, 56, 51), alarmUntil: 200 }, 0, { time: 0, price: 0 }, (t) => t + 10, 1)
  assert.equal(d.alarmUntil, 210)
  assert.equal(dragBox(box('long', 53, 56, 51), 0, { time: 0, price: 0 }, (t) => t + 10, 1).alarmUntil, undefined)
})

const sz = (o: Partial<SizeInput> = {}): SizeInput => ({
  entry: 230, target: 238.25, stop: 224.5, account: 10000, riskPct: 1, fee: 1, rate: 1.08, step: 1, ...o
})

test('positionSize: example from the design', () => {
  const r = positionSize(sz())
  assert.ok(r.qty > 0 && 'stake' in r)
  assert.equal(r.qty, 19)
  assert.equal(r.capped, false)
  close(r.stake, 4046.3, 0.01)
  assert.equal(r.stakeQuote, 4370)
  close(r.atStop, 98.76, 0.01)
  close(r.atStopPct, 0.99, 0.01)
  close(r.atTarget, 143.14, 0.01)
  close(r.atTargetPct, 1.43, 0.01)
})

test('positionSize: a short mirrored gives the same quantity', () => {
  assert.equal(positionSize(sz({ target: 221.75, stop: 235.5 })).qty, 19)
})

test('positionSize: the loss at the stop is never above the risk', () => {
  for (const dir of [1, -1])
    for (const fee of [0, 1, 5])
      for (const step of [1, 0.001, 0.000001])
        for (const entry of [0.5, 37.3, 230, 64000])
          for (const gap of [0.003, 0.02, 0.1])
            for (const rate of [1, 1.0874, 0.9036]) {
              const i = sz({
                entry, stop: entry * (1 - dir * gap), target: entry * (1 + dir * gap * 1.5),
                account: 10000, riskPct: 1, fee, rate, step
              })
              const r = positionSize(i)
              if (r.qty > 0 && 'atStop' in r) assert.ok(r.atStop <= (i.account * i.riskPct) / 100 + 1e-9, JSON.stringify(i))
            }
})

test('positionSize: capped by the account, no leverage', () => {
  const r = positionSize(sz({ account: 1000, riskPct: 2, fee: 0, entry: 100, stop: 99.9, target: 101, rate: 1 }))
  assert.equal(r.qty, 10)
  assert.ok('capped' in r && r.capped && r.stake <= 1000)
})

test('positionSize: the fee eats the risk', () => {
  assert.deepEqual(positionSize(sz({ account: 1000, riskPct: 0.1, fee: 1 })), { qty: 0, reason: 'tooSmall' })
})

test('positionSize: risk too small for one unit', () => {
  const r = positionSize(sz({ account: 1000, riskPct: 1, fee: 0, entry: 500, stop: 480, target: 540, rate: 1 }))
  assert.deepEqual(r, { qty: 0, reason: 'tooSmall' })
})

test('positionSize: rounds down without an epsilon', () => {
  // 0.3 / (1.1 - 1.0) is 2.9999999999999973 in floats; 3 units would lose 0.30000000000000027 > 0.3.
  assert.equal(positionSize(sz({ account: 30, riskPct: 1, fee: 0, entry: 1.1, stop: 1.0, target: 1.3, rate: 1 })).qty, 2)
})

test('positionSize: fractions and crypto round down to their step', () => {
  for (const step of [0.001, 0.000001]) {
    const i = sz({ entry: 64000, stop: 63000, target: 66000, rate: 1.0874, fee: 0, step })
    const r = positionSize(i)
    const raw = ((i.account * i.riskPct) / 100) * i.rate / 1000
    close(Math.round(r.qty / step) * step, r.qty, step / 1000)
    assert.ok(r.qty <= raw && raw - r.qty < step * 1.001)
  }
})

test('positionSize: account too small for one unit is told apart from too little risk', () => {
  const r = positionSize(sz({ account: 100, riskPct: 50, fee: 0, rate: 1, entry: 500, stop: 490, target: 520, step: 1 }))
  assert.deepEqual(r, { qty: 0, reason: 'account' })
  assert.deepEqual(positionSize(sz({ riskPct: 0.0001, fee: 0 })), { qty: 0, reason: 'tooSmall' })
})

test('positionSize: cap below the account limits qty', () => {
  const r = positionSize(sz({ account: 10000, riskPct: 1, fee: 0, entry: 100, stop: 95, target: 110, rate: 1, cap: 500 }))
  assert.equal(r.qty, 5)
  assert.ok('capped' in r && r.capped)
  // The risk budget still comes from the account.
  assert.equal(positionSize(sz({ account: 10000, riskPct: 1, fee: 0, entry: 100, stop: 95, target: 110, rate: 1, cap: 5000 })).qty, 20)
})

test('positionSize: without cap nothing changes', () => {
  assert.deepEqual(positionSize(sz({ cap: 10000 })), positionSize(sz()))
  assert.equal(positionSize(sz()).qty, 19)
})

test('endAgain: a box ends at its right edge, moved out when it lies before soon; a line at the view edge or soon', () => {
  const b = box('long', 100, 110, 95) // right edge at 200
  assert.equal(endAgain(b, 150, 999).alarmUntil, 200)
  const moved = endAgain(b, 300, 999) as BoxDrawing
  assert.equal(moved.alarmUntil, 300)
  assert.equal(moved.points[3].time, 300)
  assert.deepEqual(moved.points.slice(0, 3), b.points.slice(0, 3))
  const line = { id: 'h', type: 'hline', price: 100 } as const
  assert.equal(endAgain(line, 300, 500).alarmUntil, 500)
  assert.equal(endAgain(line, 300, 250).alarmUntil, 300)
})

test('dragBox with freeStop lets a long\'s stop go above the entry; without it the old clamp stays', () => {
  assert.equal(dragBox(box('long', 53, 56, 51), 2, { time: 150, price: 54 }, same, 3, true).points[2].price, 54)
  assert.equal(dragBox(box('short', 53, 50, 55), 2, { time: 150, price: 52 }, same, -3, true).points[2].price, 52)
  assert.ok(dragBox(box('long', 53, 56, 51), 2, { time: 150, price: 54 }, same, 3).points[2].price < 53)
  // Only the stop goes free: the target keeps its side.
  assert.ok(dragBox(box('long', 53, 56, 51), 1, { time: 150, price: 50 }, same, -6, true).points[1].price > 53)
})

test('boxNumbers: a stop on the profit side counts positive, reward to risk is then unbounded', () => {
  const long = boxNumbers(box('long', 53, 56, 54))
  close(long.stopAbs, 1)
  close(long.stopPct, 1.89)
  assert.equal(long.ratio, Infinity)
  const short = boxNumbers(box('short', 53, 50, 52))
  close(short.stopAbs, 1)
  assert.equal(boxNumbers(box('long', 53, 56, 53)).ratio, Infinity)
})

// Box from 100 to 200 (box()): bars every 20 s, the entry bar first.
const bar = (time: number, low: number, high: number) => ({ time, low, high })

test('pastHit: after the entry bar, the first side a bar reaches decides', () => {
  const long = box('long', 100, 110, 95)
  assert.deepEqual(pastHit(long, [bar(100, 99, 101), bar(120, 100, 105), bar(140, 104, 111), bar(160, 90, 100)]), { side: 'target', time: 140 })
  assert.deepEqual(pastHit(box('short', 100, 90, 105), [bar(100, 99, 101), bar(120, 100, 106)]), { side: 'stop', time: 120 })
})

test('pastHit: stop on a tie, nothing without the entry, inside the entry bar or past the right edge', () => {
  const long = box('long', 100, 110, 95)
  assert.deepEqual(pastHit(long, [bar(100, 99, 101), bar(120, 94, 111)]), { side: 'stop', time: 120 })
  // The entry is first touched at 140; a bar before it reaching the target does not count.
  assert.deepEqual(pastHit(long, [bar(100, 102, 104), bar(120, 104, 112), bar(140, 99, 103), bar(160, 103, 111)]), { side: 'target', time: 160 })
  assert.equal(pastHit(long, [bar(100, 102, 104), bar(120, 104, 112)]), null)
  // Order inside the entry bar is unknown: only the stop counts there.
  assert.deepEqual(pastHit(long, [bar(100, 94, 111), bar(120, 99, 101)]), { side: 'stop', time: 100 })
  assert.equal(pastHit(long, [bar(100, 99, 111), bar(120, 99, 101)]), null)
  assert.equal(pastHit(long, [bar(80, 90, 120), bar(100, 99, 101), bar(200, 90, 120)]), null)
  // Left edge before the loaded bars: the trade's start is unknown.
  assert.equal(pastHit(long, [bar(120, 99, 101), bar(140, 104, 111)]), null)
})