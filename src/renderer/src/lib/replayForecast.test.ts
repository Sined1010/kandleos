import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addForecast, feedForecasts, gradeOf, settleAtEnd, outcomeLine, outcomeText, patchForecast, pct1, putForecast, revealForecasts, takeReady,
  type ForecastOutcome, type ReplayForecast
} from './replayForecast.ts'
import type { ReplayTab } from './replay.ts'
import type { ForecastResult } from '../components/ForecastInfo'
import { setLang } from '../../../shared/i18n.ts'
import { parsePracticeLine } from '../../../shared/practice.ts'
import { probabilityAbove, scaleBands } from '../../../shared/forecast.ts'
import type { Candle, Timeframe } from '../../../shared/types.ts'

const H = 3600
/** 21 quantiles evenly from m − w to m + w (median m). */
const q = (m: number, w: number): number[] => Array.from({ length: 21 }, (_, i) => m - w + (2 * w * i) / 20)
const bar = (time: number, close: number): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 })
const shownOf = (check: ForecastResult['check'] = null): ForecastResult => ({
  times: [], steps: [], raw: [], upperWicks: [], lowerWicks: [], base: 100, baseTime: 0, check, bandScale: null, backtestPath: null
})
const fc = (o: Partial<ReplayForecast> = {}): ReplayForecast => ({
  baseTime: 10 * H, base: 100, tf: '1h', steps: [q(101, 2), q(102, 2), q(103, 2)], factor: null, shown: shownOf(), hidden: false, bars: [], ...o
})
const tabOf = (o: Partial<ReplayTab> = {}): ReplayTab => ({
  symbol: 'BTCUSDT', time: 0, start: 0, currency: 'USD', drawings: [], front: { time: 0, close: 100 }, trades: [], round: 1, ...o
})
let ids = 0
const stamp = { at: 1_700_000_000_000, id: () => `id${++ids}` }
const feedAll = (list: ReplayForecast[] | undefined, bars: Candle[], tf: Timeframe = '1h', zone?: string) => {
  const done: ForecastOutcome[] = []
  for (const b of bars) {
    const r = feedForecasts(list, b, tf, zone)
    list = r.open
    done.push(...r.done)
  }
  return { open: list ?? [], done }
}

test('putForecast replaces the same base and keeps others', () => {
  const list = putForecast(putForecast(undefined, fc({ baseTime: 2000 })), fc({ baseTime: 1000 }))
  assert.deepEqual(list.map((f) => f.baseTime), [1000, 2000])
  const next = putForecast(list, fc({ baseTime: 1000, base: 50 }))
  assert.equal(next.length, 2)
  assert.equal(next.find((f) => f.baseTime === 1000)!.base, 50)
})

test('patchForecast leaves an unknown base alone', () => {
  const list = [fc()]
  assert.equal(patchForecast(list, 1, { hidden: true }), list)
  assert.equal(patchForecast(undefined, 1, { hidden: true }), undefined)
  assert.equal(patchForecast(list, 10 * H, { hidden: true })![0].hidden, true)
})

test('feedForecasts ignores bars at or before the base and repeated times', () => {
  const r = feedAll([fc({ baseTime: 1000 })], [bar(1000, 100), bar(4600, 101), bar(4600, 101)])
  assert.equal(r.open[0].bars.length, 1)
})

test('feedForecasts drops forecasts of another candle size', () => {
  const r = feedForecasts([fc({ tf: '1h' })], bar(11 * H, 101), '4h', undefined)
  assert.deepEqual(r, { open: [], done: [] })
})

test('revealForecasts: the front bar again after ← adds nothing', () => {
  const b = bar(11 * H, 101)
  const first = revealForecasts(tabOf({ forecasts: [fc()] }), b, '1h', stamp)
  const again = revealForecasts(first.tab, b, '1h', stamp)
  assert.deepEqual(again.lines, [])
  assert.equal(again.tab.forecasts![0].bars.length, 1)
})

test('revealForecasts: lines carry seen = the new front, symbol and round', () => {
  const tab = tabOf({ front: { time: 9000, close: 101 }, symbol: 'ETHUSDT', round: 7, forecasts: [fc({ baseTime: 1000, steps: [q(101, 2)] })] })
  const r = revealForecasts(tab, bar(4600, 101), '1h', stamp)
  assert.equal(r.lines.length, 1)
  const l = r.lines[0]
  assert.equal(l.seen, 9000)
  assert.ok('forecast' in l)
  assert.equal(l.forecast.symbol, 'ETHUSDT')
  assert.equal(l.forecast.round, 7)
  assert.equal(l.forecast.tf, '1h')
  assert.equal(l.at, stamp.at)
  assert.deepEqual(r.tab.fcDone, r.done)
  assert.equal(r.done.length, 1)
  assert.deepEqual(r.tab.forecasts, [])
})

test('addForecast stores a pending check as null', () => {
  const r = addForecast(tabOf(), fc({ shown: shownOf('pending') }), stamp)
  assert.equal(r.tab.forecasts![0].shown.check, null)
})

test("settles after n revealed bars with settleEntry's numbers", () => {
  const r = feedAll([fc()], [bar(11 * H, 101), bar(12 * H, 102), bar(13 * H, 104)])
  assert.equal(r.done.length, 1)
  const o = r.done[0]
  assert.equal(o.dir, true)
  assert.ok(Math.abs(o.err - (0 + 0 + 1 / 104) / 3) < 1e-9)
  assert.ok(Math.abs(o.naive - (1 / 101 + 2 / 102 + 4 / 104) / 3) < 1e-9)
  assert.equal(o.time, 13 * H)
  assert.equal(o.n, 3)
  assert.equal(o.baseTime, 10 * H)
  assert.equal(r.open.length, 0)
})

test('counts bars, not calendar slots', () => {
  const day = (d: number) => Date.UTC(2024, 11, d, 14, 30) / 1000
  // Friday 20 Dec 2024, then Mon 23, Tue 24, Thu 26 (Wednesday is Christmas).
  const f = fc({ tf: '1D', baseTime: day(20) })
  const r = feedAll([f], [bar(day(23), 101), bar(day(24), 102), bar(day(26), 103)], '1D', 'America/New_York')
  assert.equal(r.done.length, 1)
  assert.equal(r.done[0].time, day(26))
})

test('uses only the first n bars', () => {
  const r = feedAll([fc({ steps: [q(101, 2), q(102, 2)] })], [bar(11 * H, 101), bar(12 * H, 102), bar(13 * H, 150)])
  assert.equal(r.done.length, 1)
  assert.equal(r.done[0].time, 12 * H)
  assert.equal(r.done[0].err, 0)
})

test('shown band uses the factor', () => {
  // Raw 80 % band of q(100, 1) is 99.2…100.8: the close 102 is outside; stretched by 5 it is inside.
  const bars = [bar(11 * H, 102)]
  assert.equal(feedAll([fc({ steps: [q(100, 1)], factor: 5 })], bars).done[0].in80, 1)
  assert.equal(feedAll([fc({ steps: [q(100, 1)], factor: null })], bars).done[0].in80, 0)
})

test('takeReady settles a forecast that arrives with all its bars', () => {
  const f = fc({ bars: [bar(11 * H, 101), bar(12 * H, 102), bar(13 * H, 103)] })
  const r = takeReady(putForecast(undefined, f), undefined)
  assert.equal(r.done.length, 1)
  assert.equal(r.open.length, 0)
})

test('hidden forecasts still settle', () => {
  const r = feedAll([fc({ hidden: true })], [bar(11 * H, 101), bar(12 * H, 102), bar(13 * H, 103)])
  assert.equal(r.done.length, 1)
})

test('outcomeLine has the stored shape', () => {
  const o: ForecastOutcome = { baseTime: 1000, time: 4600, tf: '1h', n: 1, dir: true, err: 0.01, naive: 0.02, in80: 1 }
  const l = outcomeLine(o, { id: 'x', symbol: 'ETHUSDT', tf: '1h', round: 7, seen: 9000, at: 5 })
  const { tf: _, ...rest } = o
  assert.deepEqual(l, { v: 1, at: 5, seen: 9000, forecast: { id: 'x', symbol: 'ETHUSDT', tf: '1h', round: 7, ...rest } })
  assert.deepEqual(parsePracticeLine(JSON.parse(JSON.stringify(l))), l)
})

test('outcomes carry the candle size of their forecast', () => {
  const r = feedAll([fc({ tf: '4h', steps: [q(101, 2)] })], [bar(14 * H, 101)], '4h')
  assert.equal(r.done[0].tf, '4h')
})

test('revealForecasts without open forecasts returns the same tab', () => {
  const tab = tabOf({ fcDone: [] })
  assert.equal(revealForecasts(tab, bar(11 * H, 101), '1h', stamp).tab, tab)
  const none = tabOf({ forecasts: [] })
  assert.equal(revealForecasts(none, bar(11 * H, 101), '1h', stamp).tab, none)
})

test('revealForecasts keeps fcDone and unchanged forecasts by reference', () => {
  const tab = tabOf({ forecasts: [fc()], fcDone: [] })
  const r = revealForecasts(tab, bar(11 * H, 101), '1h', stamp)
  assert.equal(r.tab.fcDone, tab.fcDone)
  assert.notEqual(r.tab.forecasts, tab.forecasts)
  // The same bar again changes no forecast: the list keeps its reference too.
  const again = revealForecasts(r.tab, bar(11 * H, 101), '1h', stamp)
  assert.equal(again.tab.forecasts, r.tab.forecasts)
  assert.equal(again.tab.fcDone, tab.fcDone)
})

test('a close at or below 0 or an unusable quantile is not settled', () => {
  assert.deepEqual(feedAll([fc({ steps: [q(101, 2)] })], [bar(11 * H, 0)]).done, [])
  assert.deepEqual(feedAll([fc({ steps: [q(101, 2)] })], [bar(11 * H, -5)]).done, [])
  assert.deepEqual(feedAll([fc({ steps: [q(NaN, 2)] })], [bar(11 * H, 101)]).done, [])
})

test('settleAtEnd rates open forecasts on the bars they got; none without bars or of another size', () => {
  const part = fc({ bars: [bar(11 * H, 101), bar(12 * H, 102)] })
  const none = fc({ baseTime: 12 * H })
  const other = fc({ baseTime: 9 * H, tf: '4h', bars: [bar(11 * H, 101)] })
  const tab = tabOf({ front: { time: 13 * H, close: 102 }, forecasts: [other, part, none] })
  const r = settleAtEnd(tab, '1h', stamp)
  assert.equal(r.done.length, 1)
  assert.equal(r.done[0].n, 2)
  assert.equal(r.done[0].planned, 3)
  assert.equal(r.done[0].time, 12 * H)
  assert.deepEqual(r.tab.forecasts, [other, none])
  assert.equal(r.lines.length, 1)
  const rec = 'forecast' in r.lines[0] ? r.lines[0].forecast : undefined
  assert.equal(rec?.n, 2)
  assert.equal('planned' in (rec ?? {}), false)
  assert.equal(settleAtEnd(tabOf({ forecasts: [none] }), '1h', stamp).tab.forecasts?.length, 1)
  setLang('de')
  assert.ok(outcomeText(r.done[0]).head.startsWith('KI-Prognose nach 2 von 3 Kerzen:'))
})

test('pct1', () => {
  setLang('de')
  assert.equal(pct1(0.032), '3,2 %')
  assert.equal(pct1(0.0183), '1,8 %')
  assert.equal(pct1(0.03), '3,0 %')
  setLang('en')
  assert.equal(pct1(0.032), '3.2 %')
  setLang('de')
})

test('gradeOf: direction first, then against "price stays the same"', () => {
  assert.equal(gradeOf({ dir: true, err: 0.021, naive: 0.034 }), 'better')
  assert.equal(gradeOf({ dir: true, err: 0.31, naive: 0.287 }), 'worse')
  assert.equal(gradeOf({ dir: true, err: 0, naive: 0 }), 'better')
  assert.equal(gradeOf({ dir: false, err: 0.01, naive: 0.5 }), 'wrong')
})

test('gradeOf: no clear view (40–60 %) is unclear, whatever happened', () => {
  assert.equal(gradeOf({ dir: false, err: 0.01, naive: 0.5, up: 0.55 }), 'unclear')
  assert.equal(gradeOf({ dir: true, err: 0.01, naive: 0.5, up: 0.4 }), 'unclear')
  assert.equal(gradeOf({ dir: true, err: 0.01, naive: 0.5, up: 0.6 }), 'unclear')
  assert.equal(gradeOf({ dir: true, err: 0.01, naive: 0.5, up: 0.61 }), 'better')
  assert.equal(gradeOf({ dir: false, err: 0.01, naive: 0.5, up: 0.2 }), 'wrong')
})

test('settled outcomes carry the chance of the shown last step', () => {
  const r = feedAll([fc()], [bar(11 * H, 101), bar(12 * H, 102), bar(13 * H, 104)])
  assert.equal(r.done[0].up, probabilityAbove(q(103, 2), 100))
  // Stretched by the factor, as the summary card shows it.
  const s = feedAll([fc({ steps: [q(100.5, 1)], factor: 5 })], [bar(11 * H, 101)])
  const shown = probabilityAbove(scaleBands([q(100.5, 1)], 5)[0], 100)
  assert.notEqual(shown, probabilityAbove(q(100.5, 1), 100))
  assert.ok(Math.abs(s.done[0].up! - shown) < 1e-9)
})

test('settleAtEnd takes the chance of the whole forecast, not of the cut step', () => {
  // Cut after 2 bars the last step would say 45 %; the forecast as shown said ≥ 99 %.
  const part = fc({ steps: [q(100.5, 2), q(99.9, 2), q(103, 2)], bars: [bar(11 * H, 101), bar(12 * H, 102)] })
  const r = settleAtEnd(tabOf({ front: { time: 13 * H, close: 102 }, forecasts: [part] }), '1h', stamp)
  assert.equal(r.done[0].up, probabilityAbove(q(103, 2), 100))
  const rec = 'forecast' in r.lines[0] ? r.lines[0].forecast : undefined
  assert.equal(rec?.up, r.done[0].up)
})

test('outcomeText: unclear, and the chance leads the detail', () => {
  const o: ForecastOutcome = { baseTime: 0, time: 0, tf: '1h', n: 10, dir: false, err: 0.02, naive: 0.03, in80: 0.8, up: 0.55 }
  setLang('de')
  assert.deepEqual(outcomeText(o), {
    head: 'KI-Prognose: keine klare Richtung',
    detail: 'Chance ↑ 55 % · Abweichung 2,0 % · Kurs bleibt gleich 3,0 % · im 80 %-Bereich: 8 von 10 Kerzen'
  })
  assert.equal(outcomeText({ ...o, up: 0.8, dir: true }).head, 'KI-Prognose: Richtung stimmte, genauer als „Kurs bleibt gleich“')
  setLang('en')
  assert.deepEqual(outcomeText(o), {
    head: 'AI forecast: no clear direction',
    detail: 'Chance ↑ 55 % · off by 2.0 % · price stays the same 3.0 % · in the 80 % range: 8 of 10 candles'
  })
  setLang('de')
})

test('outcomeLine stores the chance when there is one', () => {
  const o: ForecastOutcome = { baseTime: 1000, time: 4600, tf: '1h', n: 1, dir: true, err: 0.01, naive: 0.02, in80: 1, up: 0.72 }
  const l = outcomeLine(o, { id: 'x', symbol: 'ETHUSDT', tf: '1h', round: 7, seen: 9000, at: 5 })
  assert.equal('forecast' in l && l.forecast.up, 0.72)
  assert.deepEqual(parsePracticeLine(JSON.parse(JSON.stringify(l))), l)
})

test('outcomeText: head and grey detail', () => {
  const o: ForecastOutcome = { baseTime: 0, time: 0, tf: '1h', n: 10, dir: true, err: 0.31, naive: 0.287, in80: 0.6 }
  setLang('de')
  assert.deepEqual(outcomeText(o), {
    head: 'KI-Prognose: Richtung stimmte, aber ungenauer als „Kurs bleibt gleich“',
    detail: 'Abweichung 31,0 % · Kurs bleibt gleich 28,7 % · im 80 %-Bereich: 6 von 10 Kerzen'
  })
  assert.equal(outcomeText({ ...o, err: 0.021, naive: 0.034 }).head, 'KI-Prognose: Richtung stimmte, genauer als „Kurs bleibt gleich“')
  assert.equal(outcomeText({ ...o, dir: false }).head, 'KI-Prognose: Richtung falsch')
  assert.equal(
    outcomeText({ ...o, n: 7, planned: 10, in80: 1, err: 0.014, naive: 0.02 }).head,
    'KI-Prognose nach 7 von 10 Kerzen: Richtung stimmte, genauer als „Kurs bleibt gleich“'
  )
  assert.equal(outcomeText({ ...o, n: 7, planned: 10, in80: 1 }).detail?.endsWith('7 von 7 Kerzen'), true)
  setLang('en')
  assert.deepEqual(outcomeText({ ...o, dir: false }), {
    head: 'AI forecast: direction wrong',
    detail: 'Off by 31.0 % · price stays the same 28.7 % · in the 80 % range: 6 of 10 candles'
  })
  setLang('de')
})
