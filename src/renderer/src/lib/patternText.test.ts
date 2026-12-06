import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setLang } from '../../../shared/i18n.ts'
import { dirText, lookBackLines, resultLine, resultsNotice, waitText } from './patternText.ts'

test('look-back lines: both shares, then cases and verdict', () => {
  setLang('de')
  assert.deepEqual(lookBackLines({ n: 38, hit: 0.55, base: 0.51, verdict: 'none' }, 86400), [
    'Im Rückblick richtig: 55 % · ohne Muster 51 %',
    '38 Fälle · kein klarer Vorteil'
  ])
})

test('look-back lines: rare cases show no shares', () => {
  setLang('de')
  assert.deepEqual(lookBackLines({ n: 5, hit: 0.8, base: 0.5, verdict: 'rare' }, 86400), ['5 Fälle · zu selten für eine Aussage'])
})

test('look-back lines: small bars add the chance note', () => {
  setLang('de')
  const lines = lookBackLines({ n: 40, hit: 0.7, base: 0.5, verdict: 'better' }, 900)
  assert.equal(lines.at(-1), '40 Fälle · bisher besser als ohne Muster · auf kleinen Kerzen meist Zufall')
})

test('result line: signed move with a real minus, none when it rounds to 0,0', () => {
  setLang('de')
  assert.equal(resultLine({ id: 'doji', ok: true, move: 0.13 }), 'Doji getroffen · +13,0 % in 5 Kerzen')
  assert.equal(resultLine({ id: 'hammer', ok: false, move: -0.021 }), 'Hammer verfehlt · −2,1 % in 5 Kerzen')
  assert.equal(resultLine({ id: 'doji', ok: true, move: 0.0001 }), 'Doji getroffen · 0,0 % in 5 Kerzen')
})

test('results notice: one gives the line, several give names and results only', () => {
  setLang('de')
  const r = (id: 'hammer' | 'bullEngulfing', ok: boolean) => ({ id, ok, move: 0.01, dir: 'up', end: 0, len: 1 }) as never
  assert.equal(resultsNotice([r('hammer', true), r('bullEngulfing', false)]), 'Hammer getroffen · Bullish Engulfing verfehlt')
})

test('direction text: where the pattern pointed', () => {
  setLang('de')
  assert.equal(dirText('up'), 'deutete auf steigend')
  assert.equal(dirText('down'), 'deutete auf fallend')
  setLang('en')
  assert.equal(dirText('up'), 'pointed up')
  assert.equal(dirText('down'), 'pointed down')
  setLang('de')
})

test('wait text: singular for one candle', () => {
  setLang('de')
  assert.equal(waitText('doji', 1), 'Doji: Ergebnis in 1 Kerze')
  assert.equal(waitText('doji', 2), 'Doji: Ergebnis in 2 Kerzen')
})
