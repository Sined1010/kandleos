import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Candle } from '../../../shared/types.ts'
import { entryContext } from './entryContext.ts'

const mk = (closes: number[]): Candle[] =>
  closes.map((c, i) => ({ time: i, open: c, high: c + 0.1, low: c - 0.1, close: c, volume: 1 }))
const flat = (n: number) => mk(Array(n).fill(100))
const rising = (n: number) => mk(Array.from({ length: n }, (_, i) => 100 + i))
const falling = (n: number) => mk(Array.from({ length: n }, (_, i) => 200 - i))
/** One forecast step from median − 10 to median + 10 in steps of 1 (median at index 10). */
const fc = (median: number, baseTime: number, endTime: number) => ({
  baseTime,
  times: [endTime],
  steps: [Array.from({ length: 21 }, (_, i) => median - 10 + i)]
})

test('a forecast with 40–60 % chance against the close gives no direction', () => {
  // Close 100 in the band 91…111: chance of a higher close 55 %, though the median is above.
  assert.equal('fc' in entryContext(flat(20), fc(101, 10, 30), 20), false)
})

test('no forecast, no trend under 50 bars', () => {
  assert.deepEqual(entryContext(flat(20), null, 20), {})
})

test('trend up / down against sma 50', () => {
  assert.equal(entryContext(rising(60), null, 60).trend, 'up')
  assert.equal(entryContext(falling(60), null, 60).trend, 'down')
})

test('forecast up / down / ended', () => {
  const b = flat(20) // last close 100
  assert.equal(entryContext(b, fc(105, 10, 30), 20).fc, 'up')
  assert.equal(entryContext(b, fc(95, 10, 30), 20).fc, 'down')
  assert.equal('fc' in entryContext(b, fc(100, 10, 30), 20), false)
  assert.equal('fc' in entryContext(b, fc(105, 10, 20), 20), false)
})

test('forecast from the future is ignored', () => {
  assert.equal('fc' in entryContext(flat(20), fc(105, 20, 30), 20), false)
})

test('stale base compares with the last close', () => {
  const b = mk([...Array(19).fill(100), 108])
  assert.equal(entryContext(b, fc(105, 10, 30), 20).fc, 'down')
})

test('bars after front are ignored', () => {
  assert.deepEqual(entryContext([...flat(20), ...rising(60).map((c, i) => ({ ...c, time: 20 + i }))], null, 20), {})
})

test('pattern found', () => {
  const bar = (open: number, high: number, low: number, close: number, time: number): Candle => ({ time, open, high, low, close, volume: 1 })
  const down = Array.from({ length: 6 }, (_, i) => {
    const k = 2 * (5 - i)
    return bar(100 + k, 100.5 + k, 98.5 + k, 99 + k, i)
  })
  const c = [...down, bar(98, 101, 90, 100.8, 6)]
  assert.deepEqual(entryContext(c, null, 7).patterns, ['hammer'])
})
