import test from 'node:test'
import assert from 'node:assert/strict'
import { afterStart, aheadBefore, aheadSpan, appendNewer, barEnd, finished, historyKey, knownBy, knownEvents, presentEdge, replayBundleMs, replayOf, shownDrawings, withShown, type ReplayTab } from './replay.ts'
import { TF_SECONDS, type Candle, type Timeframe } from '../../../shared/types.ts'
import type { Drawing } from '../store/useStore.ts'
import type { ChartEvent, InsiderDeal } from '../../../shared/events.ts'

const c = (time: number): Candle => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 })
const times = (a: Candle[] | null) => a?.map((x) => x.time)
const DAY = 86400
const utc = (y: number, m: number, d = 1, h = 0) => Date.UTC(y, m, d, h) / 1000

test('barEnd: fixed sizes end one size later, month sizes where the next period starts', () => {
  assert.equal(barEnd(600, '5m'), 900)
  assert.equal(barEnd(utc(2024, 0), '1M'), utc(2024, 1))
  assert.equal(barEnd(utc(2024, 0), '3M'), utc(2024, 3))
  // Yahoo dates month bars in the exchange zone: January in New York ends at midnight there.
  assert.equal(barEnd(utc(2024, 0, 1, 5), '1M', 'America/New_York'), utc(2024, 1, 1, 5))
})

test('finished: only bars that ended by the limit', () => {
  assert.deepEqual(times(finished([c(0), c(300), c(600)], 900, '5m')), [0, 300, 600])
  assert.deepEqual(times(finished([c(0), c(300), c(600)], 899, '5m')), [0, 300])
  // Binance leaves out the bar at `before`, stocks send it: either way it has not ended at `before`.
  assert.deepEqual(times(finished([c(0), c(300), c(600), c(900)], 900, '5m')), [0, 300, 600])
  // 5m replay stands at Tuesday 14:40: daily bars show up to Monday.
  assert.deepEqual(times(finished([c(4 * DAY), c(5 * DAY)], 5 * DAY + 14 * 3600 + 2400, '1D')), [4 * DAY])
  assert.deepEqual(finished([c(600)], 100, '5m'), [])
})

test('aheadSpan stays inside every source section and spans a long weekend', () => {
  // Smallest section per size in days: stocks.ts YAHOO and FINNHUB, alpaca.ts DAYS. Binance sends 1000 bars.
  const days: Partial<Record<Timeframe, number>> = { '1m': 5, '5m': 30, '15m': 30, '30m': 30, '1h': 180, '2h': 365, '4h': 365, '1D': 1825, '1W': 3650 }
  for (const [tf, d] of Object.entries(days) as [Timeframe, number][]) {
    assert.ok(aheadSpan(tf, false) < d * DAY, tf)
    assert.ok(aheadSpan(tf, false) >= 4 * DAY, tf)
    assert.ok(aheadSpan(tf, true) < 1000 * TF_SECONDS[tf], tf)
  }
  assert.equal(aheadSpan('3M', true), Infinity)
  assert.equal(aheadSpan('1M', false), Infinity)
})

test('aheadBefore: one span past the last bar or the last request, never past now', () => {
  assert.equal(aheadBefore(1000, 0, '1m', true, 1e9), 1000 + 500 * 60)
  assert.equal(aheadBefore(1000, 0, '1m', false, 1e9), 1000 + 4 * DAY)
  assert.equal(aheadBefore(1000, 5000, '1m', true, 1e9), 5000 + 500 * 60)
  assert.equal(aheadBefore(1000, 0, '1m', true, 2000), 2000)
  assert.equal(aheadBefore(1000, 0, '1M', true, 2000), 2000)
})

test('appendNewer: finished bars after the last one; null without a bar to connect to', () => {
  assert.deepEqual(times(appendNewer(600, [c(300), c(600), c(900), c(1200)], 1500, '5m')), [900, 1200])
  assert.deepEqual(times(appendNewer(600, [c(600), c(900), c(1200)], 1400, '5m')), [900])
  assert.deepEqual(times(appendNewer(600, [c(300), c(600)], 1500, '5m')), [])
  assert.equal(appendNewer(600, [c(1200), c(1500)], 3000, '5m'), null)
  assert.deepEqual(appendNewer(600, [], 3000, '5m'), [])
})

test('appendNewer: a first bar after the last one is a closure once a section reached past it', () => {
  // 1m, last bar Wednesday; the section up to Sunday brought nothing new, the next one starts after the last bar.
  const last = utc(2024, 2, 27, 16)
  const reach = last + 4 * DAY
  const reopen = utc(2024, 3, 2, 7)
  assert.deepEqual(times(appendNewer(last, [c(reopen), c(reopen + 60)], reach + 4 * DAY, '1m', 'UTC', reach)), [reopen, reopen + 60])
  // After a section that brought bars and reached into the weekend: the next one starts after the last bar, too.
  assert.deepEqual(times(appendNewer(last, [c(last + 5 * DAY)], last + 6 * DAY, '1m', 'UTC', last + 3 * DAY)), [last + 5 * DAY])
  // The first section (nothing checked past the last bar yet) still needs a bar to connect to.
  assert.equal(appendNewer(last, [c(reopen)], reach + 4 * DAY, '1m', 'UTC', 0), null)
  assert.equal(appendNewer(last, [c(reopen)], reach + 4 * DAY, '1m', 'UTC', last), null)
})

test('presentEdge: crypto up to now, stocks a delay margin plus one bar before now', () => {
  assert.equal(presentEdge(1e9, '5m', true), 1e9)
  assert.equal(presentEdge(1e9, '5m', false), 1e9 - 45 * 60 - 300)
  assert.equal(presentEdge(1e9, '1D', false), 1e9 - 45 * 60 - DAY)
})

test('replayBundleMs: 0.5 s up to 4,000 bars, 1 s above', () => {
  assert.equal(replayBundleMs(1000), 500)
  assert.equal(replayBundleMs(4000), 500)
  assert.equal(replayBundleMs(4001), 1000)
})

const d = (id: string) => ({ id, type: 'hline', price: 1 }) as Drawing
const live = { activeTab: 't1', symbol: 'BTCUSDT', drawings: { 't1:BTCUSDT': [d('real')] }, replay: {} as Record<string, ReplayTab> }
const on = { ...live, replay: { t1: { symbol: 'BTCUSDT', time: 900, start: 900, currency: 'USDT', drawings: [d('practice')], front: { time: 900, close: 1 }, trades: [], round: 1 } } }

test('replayOf: only while the tab still shows the replayed symbol', () => {
  assert.equal(replayOf(live), undefined)
  assert.equal(replayOf(on)?.time, 900)
  assert.equal(replayOf({ ...on, symbol: 'ETHUSDT' }), undefined)
  assert.equal(replayOf({ ...on, activeTab: 't2' }), undefined)
})

test('in replay the commands see and change the practice list only', () => {
  assert.deepEqual(shownDrawings(live)?.map((x) => x.id), ['real'])
  assert.deepEqual(shownDrawings(on)?.map((x) => x.id), ['practice'])
  const patch = withShown(on, [])
  assert.ok(!('drawings' in patch))
  assert.deepEqual(patch, { replay: { t1: { ...on.replay.t1, drawings: [] } } })
  assert.deepEqual(withShown(live, []), { drawings: { 't1:BTCUSDT': [] } })
})

test('historyKey: an undo stack of its own in replay, under the tab prefix', () => {
  assert.equal(historyKey(live), 't1:BTCUSDT')
  assert.equal(historyKey(on), 't1:BTCUSDT:replay')
})

test('knownBy: news by time, dated events after their day, insider deals after publication', () => {
  const until = Date.UTC(2024, 4, 15, 14) / 1000
  assert.equal(knownBy({ date: '2024-05-15', time: until - 60 }, until, 'UTC'), true)
  assert.equal(knownBy({ date: '2024-05-15', time: until + 60 }, until, 'UTC'), false)
  assert.equal(knownBy({ date: '2024-05-14' }, until, 'UTC'), true)
  assert.equal(knownBy({ date: '2024-05-15' }, until, 'UTC'), false)
  assert.equal(knownBy({ date: '2024-05-10', deal: { published: '2024-05-20' } }, until, 'UTC'), false)
  assert.equal(knownBy({ date: '2024-05-10', deal: { published: '2024-05-13' } }, until, 'UTC'), true)
  // A cluster's badge waits for the publication of its last buy, not for the day after that trade.
  assert.equal(knownBy({ date: '2024-05-13', published: '2024-05-16' }, until, 'UTC'), false)
})

test('knownEvents: a known buy counts as in a cluster only once the cluster is known', () => {
  const until = Date.UTC(2024, 4, 15, 14) / 1000
  const deal = (date: string, published: string, person: string) =>
    ({ id: `I|${date}|${person}|buy`, kind: 'insider', group: 'insider', level: 2, date, side: 'buy', inCluster: true, deal: { published } as InsiderDeal }) as ChartEvent
  const early = deal('2024-05-08', '2024-05-09', 'A')
  const late = deal('2024-05-10', '2024-05-20', 'B')
  const cluster = { id: 'C|2024-05-08|2', kind: 'cluster', group: 'insider', level: 3, date: '2024-05-10', side: 'buy', published: '2024-05-20' } as ChartEvent
  // The second buy is not public yet: the first one is shown as a plain buy.
  assert.deepEqual(knownEvents([cluster, early, late], until, 'UTC'), [{ ...early, inCluster: false }])
  // Once the whole cluster is public both keep the mark.
  const after = Date.UTC(2024, 4, 22) / 1000
  assert.deepEqual(knownEvents([cluster, early, late], after, 'UTC'), [cluster, early, late])
})

test('afterStart: a bar still running at the start counts, a finished one not', () => {
  const start = utc(2024, 0, 2, 10) + 1800 // 10:30
  assert.equal(afterStart(utc(2024, 0, 2, 10), start, '1h'), true)
  assert.equal(afterStart(utc(2024, 0, 2, 9), start, '1h'), false)
  assert.equal(afterStart(utc(2024, 0, 2, 11), start, '1h'), true)
  // 1D bar dated at New York midnight (05:00 UTC): running at noon that day, finished the day after.
  const day = utc(2024, 0, 2, 5)
  assert.equal(afterStart(day, day + 7 * 3600, '1D', 'America/New_York'), true)
  assert.equal(afterStart(day, day + DAY, '1D', 'America/New_York'), false)
})
