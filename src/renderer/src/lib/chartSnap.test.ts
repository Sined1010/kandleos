import test from 'node:test'
import assert from 'node:assert/strict'
import type { IChartApi } from 'lightweight-charts'
import { setSnapChart, snapAiNote, snapFooter, snapName, withSnapping } from './chartSnap.ts'
import { setLang } from '../../../shared/i18n.ts'

const now = new Date(2026, 11, 6, 14, 32)

test('snapName: date, candle size, cleaned symbol', () => {
  assert.equal(snapName('BTCUSDT', '1D', now, false), 'KandleOS-BTCUSDT-1D-2026-12-06.png')
  assert.equal(snapName('^GSPC', '1D', now, false), 'KandleOS-_GSPC-1D-2026-12-06.png')
  assert.equal(snapName('EURUSD=X', '1h', now, true), 'KandleOS-EURUSD_X-1h-Replay-2026-12-06.png')
  assert.equal(snapName('BTC/USDT', '3M', now, false), 'KandleOS-BTC_USDT-3Mo-2026-12-06.png')
  assert.equal(snapName('SAP.DE', '15m', now, false), 'KandleOS-SAP.DE-15m-2026-12-06.png')
})

test('snapFooter: the value apart (shown big), then candle size and when', () => {
  setLang('de')
  assert.deepEqual(snapFooter('ANT', '1D', now, undefined, 'Anthropic'), { name: 'Anthropic', detail: 'ANT · 1D · 06.12.2026, 14:32' })
  assert.deepEqual(snapFooter('ANT', '1D', now, undefined, 'ANT'), { name: 'ANT', detail: '1D · 06.12.2026, 14:32' })
  assert.deepEqual(snapFooter('BTCUSDT', '1D', now), { name: 'BTCUSDT', detail: '1D · 06.12.2026, 14:32' })
  setLang('en')
  assert.deepEqual(snapFooter('BTCUSDT', '1D', now), { name: 'BTCUSDT', detail: '1D · Dec 6, 2026, 2:32 PM' })
  setLang('de')
})

test('snapAiNote: names what the AI drew, nothing when it drew nothing', () => {
  setLang('de')
  assert.equal(snapAiNote(false, false), '')
  assert.equal(snapAiNote(true, false), 'KI-Prognose')
  assert.equal(snapAiNote(false, true), 'KI-Analyse')
  assert.equal(snapAiNote(true, true), 'KI-Prognose · KI-Analyse')
  setLang('en')
  assert.equal(snapAiNote(true, true), 'AI forecast · AI analysis')
  setLang('de')
})

test('snapFooter in replay: as of the last shown candle, time only below a day', () => {
  setLang('de')
  const day = new Date(2024, 2, 14, 1, 0).getTime() / 1000
  assert.deepEqual(snapFooter('BTCUSDT', '1D', now, day), { name: 'BTCUSDT', detail: '1D · Replay, Stand 14.03.2024' })
  const hour = new Date(2024, 2, 14, 9, 0).getTime() / 1000
  assert.deepEqual(snapFooter('BTCUSDT', '1h', now, hour), { name: 'BTCUSDT', detail: '1h · Replay, Stand 14.03.2024, 09:00' })
  setLang('en')
  assert.deepEqual(snapFooter('BTCUSDT', '1D', now, day), { name: 'BTCUSDT', detail: '1D · Replay, as of Mar 14, 2024' })
  setLang('de')
})

test('withSnapping hides the crosshair and restores it as it was, though options() is live', async () => {
  // lightweight-charts hands out its live options object: what was read before must not change with it.
  const live = { mode: 0 }
  const merge = (o: { crosshair: { mode: number } }) => void Object.assign(live, o.crosshair)
  const chart = { options: () => ({ crosshair: live }), applyOptions: merge } as unknown as IChartApi
  const cls = new Set<string>()
  Object.assign(globalThis, {
    document: { querySelectorAll: () => [], documentElement: { classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) } } },
    requestAnimationFrame: (f: () => void) => setTimeout(f, 0)
  })
  let during = ''
  await withSnapping({ name: 'x', detail: 'y' }, async () => void (during = `${live.mode} ${cls.has('snapping')}`), chart)
  assert.equal(during, '2 true')
  assert.deepEqual(live, { mode: 0 })
  assert.equal(cls.has('snapping'), false)
})

test('withSnapping goes on when the page draws no frames (window not shown)', async () => {
  const cls = new Set<string>()
  Object.assign(globalThis, {
    document: { querySelectorAll: () => [], documentElement: { classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) } } },
    requestAnimationFrame: () => 0
  })
  const done = await Promise.race([withSnapping({ name: 'x', detail: 'y' }, async () => 'ran'), new Promise((r) => setTimeout(() => r('stuck'), 2000))])
  assert.equal(done, 'ran')
  assert.equal(cls.has('snapping'), false)
})

test('withSnapping writes the value and the rest into their own footer fields', async () => {
  const name = { dataset: { snap: 'name' }, textContent: '' }
  const detail = { dataset: { snap: 'detail' }, textContent: '' }
  Object.assign(globalThis, {
    document: { querySelectorAll: () => [name, detail], documentElement: { classList: { add() {}, remove() {} } } },
    requestAnimationFrame: (f: () => void) => setTimeout(f, 0)
  })
  await withSnapping({ name: 'Anthropic', detail: 'ANT · 1D · 06.12.2026, 19:49' }, async () => {})
  assert.deepEqual([name.textContent, detail.textContent], ['Anthropic', 'ANT · 1D · 06.12.2026, 19:49'])
})

test('withSnapping without a chart hides the crosshair of the chart on screen (phone share)', async () => {
  const live = { mode: 1 }
  const chart = { options: () => ({ crosshair: live }), applyOptions: (o: { crosshair: { mode: number } }) => void Object.assign(live, o.crosshair) } as unknown as IChartApi
  Object.assign(globalThis, {
    document: { querySelectorAll: () => [], documentElement: { classList: { add() {}, remove() {} } } },
    requestAnimationFrame: (f: () => void) => setTimeout(f, 0)
  })
  setSnapChart(chart)
  let during = -1
  await withSnapping({ name: 'x', detail: 'y' }, async () => void (during = live.mode))
  setSnapChart(null)
  assert.deepEqual([during, live.mode], [2, 1])
})
