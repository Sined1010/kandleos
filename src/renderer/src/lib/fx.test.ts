import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accountCurrency,
  cleanPositionPrefs,
  fxNeed,
  fxSource,
  positionSetup,
  priceCurrency,
  toRate,
  type PositionPrefs
} from './fx.ts'
import { positionSize } from './positionBox.ts'

const close = (a: number, b: number, eps = 0.0001) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)
const prefs = (o: Partial<PositionPrefs> = {}): PositionPrefs => ({
  posAccount: 10000,
  posCurrency: 'USD',
  posRiskPct: 1,
  posFee: 0,
  posSpread: 0,
  posFractional: false,
  fxRates: {},
  fxManual: {},
  ...o
})

test('accountCurrency: null follows the language', () => {
  assert.equal(accountCurrency(null, 'de'), 'EUR')
  assert.equal(accountCurrency(null, 'en'), 'USD')
  assert.equal(accountCurrency('CHF', 'de'), 'CHF')
})

test('priceCurrency: kinds', () => {
  assert.deepEqual(priceCurrency('AAPL', 'USD'), { code: 'USD', factor: 1 })
  assert.deepEqual(priceCurrency('VOD.L', 'GBp'), { code: 'GBP', factor: 100 })
  assert.deepEqual(priceCurrency('NPN.JO', 'ZAc'), { code: 'ZAR', factor: 100 })
  assert.deepEqual(priceCurrency('BTCUSDT', 'USDT'), { code: 'USD', factor: 1, stable: 'USDT' })
  assert.deepEqual(priceCurrency('ETHBTC', 'BTC'), { code: 'BTC', factor: 1 })
  assert.equal(priceCurrency('^GSPC', 'USD'), 'notTradable')
  assert.equal(priceCurrency('GC=F', 'USD'), 'notTradable')
  assert.equal(priceCurrency('EURUSD=X', 'USD'), 'notTradable')
  assert.equal(priceCurrency('AAPL', ''), 'unknown')
})

test('fxSource: sources', () => {
  assert.deepEqual(fxSource('EUR', 'USD', 'none', false), { kind: 'binance', invert: false })
  assert.deepEqual(fxSource('USD', 'EUR', 'none', false), { kind: 'binance', invert: true })
  assert.deepEqual(fxSource('CHF', 'USD', 'yahoo', false), { kind: 'yahoo', symbol: 'CHFUSD=X' })
  assert.deepEqual(fxSource('CHF', 'USD', 'alpaca', true), { kind: 'yahoo', symbol: 'CHFUSD=X' })
  assert.equal(fxSource('CHF', 'USD', 'alpaca', false), null)
  assert.equal(fxSource('EUR', 'BTC', 'yahoo', false), null)
})

test('positionSetup: off, blocked, same currency', () => {
  assert.deepEqual(positionSetup('AAPL', 'USD', 'en', prefs({ posAccount: null })), { kind: 'off' })
  assert.deepEqual(positionSetup('AAPL', 'USD', 'en', prefs({ posAccount: 0 })), { kind: 'off' })
  assert.deepEqual(positionSetup('^GSPC', 'USD', 'en', prefs()), { kind: 'blocked', reason: 'notTradable' })
  const s = positionSetup('AAPL', 'USD', 'en', prefs())
  assert.equal(s.kind, 'ready')
  if (s.kind === 'ready') {
    assert.equal(s.rate, 1)
    assert.equal(s.rateFrom, 'same')
  }
})

test('positionSetup: pence share with a GBP account', () => {
  const s = positionSetup('VOD.L', 'GBp', 'en', prefs({ posCurrency: 'GBP' }))
  assert.equal(s.kind, 'ready')
  if (s.kind === 'ready') {
    assert.equal(s.factor, 100)
    assert.equal(s.rate, 1)
    assert.equal(s.rateFrom, 'same')
  }
})

test('positionSetup: stored rate beats manual entry', () => {
  const s = positionSetup(
    'AAPL',
    'USD',
    'en',
    prefs({
      posCurrency: 'EUR',
      fxRates: { EURUSD: { rate: 1.0874, source: 'Binance', at: 1 } },
      fxManual: { EURUSD: 1.2 }
    })
  )
  assert.equal(s.kind, 'ready')
  if (s.kind === 'ready') assert.equal(s.rate, 1.0874)
})

test('positionSetup: no rate gives noRate, manual entry gives ready', () => {
  const n = positionSetup('AAPL', 'USD', 'en', prefs({ posCurrency: 'CHF' }))
  assert.equal(n.kind, 'noRate')
  if (n.kind === 'noRate') assert.equal(n.pair, 'CHFUSD')
  const m = positionSetup('AAPL', 'USD', 'en', prefs({ posCurrency: 'CHF', fxManual: { CHFUSD: 1.13 } }))
  assert.equal(m.kind, 'ready')
  if (m.kind === 'ready') {
    assert.equal(m.rate, 1.13)
    assert.equal(m.rateFrom, 'manual')
  }
})

test('positionSetup: step by kind', () => {
  const step = (sym: string, cur: string, frac = false) => {
    const s = positionSetup(sym, cur, 'en', prefs({ posFractional: frac }))
    return s.kind === 'ready' ? s.step : -1
  }
  assert.equal(step('BTCUSDT', 'USDT'), 0.000001)
  assert.equal(step('BTCUSDT', 'USDT', true), 0.000001)
  assert.equal(step('AAPL', 'USD'), 1)
  assert.equal(step('AAPL', 'USD', true), 0.001)
})

test('positionSetup: reverse direction', () => {
  const s = positionSetup(
    'SAP.DE',
    'EUR',
    'en',
    prefs({ posCurrency: 'USD', fxRates: { USDEUR: { rate: 1 / 1.0874, source: 'Binance', at: 1 } } })
  )
  assert.equal(s.kind, 'ready')
  if (s.kind !== 'ready') return
  close(s.rate, 0.9196)
  const r = positionSize({ entry: 200, target: 220, stop: 190, account: 10000, riskPct: 1, fee: 0, rate: 0.9196, step: 1 })
  assert.equal(r.qty, 9)
})

test('fxNeed: no fetch without a reason', () => {
  const need = (o: Partial<PositionPrefs>, sym = 'AAPL', cur = 'USD', src: 'none' | 'yahoo' = 'none', box = true) =>
    fxNeed(sym, cur, 'en', prefs({ posCurrency: 'EUR', ...o }), src, false, box)
  assert.deepEqual(need({}), { pair: 'EURUSD', source: { kind: 'binance', invert: false } })
  assert.equal(need({}, 'AAPL', 'USD', 'none', false), null)
  assert.equal(need({ posAccount: null }), null)
  assert.equal(need({ posCurrency: 'USD' }), null)
  assert.equal(need({}, '^GSPC'), null)
  assert.equal(need({}, 'AAPL', ''), null)
  assert.equal(need({ posCurrency: 'CHF' }), null)
  assert.deepEqual(need({ posCurrency: 'CHF' }, 'AAPL', 'USD', 'yahoo'), {
    pair: 'CHFUSD',
    source: { kind: 'yahoo', symbol: 'CHFUSD=X' }
  })
  assert.notEqual(need({ fxRates: { EURUSD: { rate: 1.1, source: 'Binance', at: 1 } } }), null)
})

test('toRate: direction', () => {
  assert.equal(toRate(1.0874, { kind: 'binance', invert: false }), 1.0874)
  close(toRate(1.0874, { kind: 'binance', invert: true }), 0.9196)
  assert.equal(toRate(0.9036, { kind: 'yahoo', symbol: 'CHFGBP=X' }), 0.9036)
})

test('cleanPositionPrefs: broken persisted values fall back to defaults', () => {
  const d = cleanPositionPrefs({ fxRates: null, fxManual: [], posAccount: -5, posCurrency: 'XYZ', posRiskPct: 0, posFee: -1, posSpread: -1, posFractional: 'x' })
  assert.deepEqual(d, { posAccount: null, posCurrency: null, posRiskPct: 1, posFee: 0, posSpread: 0, posFractional: false, fxRates: {}, fxManual: {} })
  const ok = { posAccount: 5000, posCurrency: 'CHF', posRiskPct: 2, posFee: 1.5, posSpread: 0.5, posFractional: true, fxRates: { EURUSD: { rate: 1.1, source: 'Yahoo', at: 1 } }, fxManual: { EURGBP: 0.85 } }
  assert.deepEqual(cleanPositionPrefs(ok as never), ok)
})

test('cleanPositionPrefs: posSpread finite and 0–10, else 0', () => {
  for (const bad of [-1, 11, NaN, Infinity, '0.5', null]) assert.equal(cleanPositionPrefs({ posSpread: bad }).posSpread, 0)
  assert.equal(cleanPositionPrefs({ posSpread: 0.5 }).posSpread, 0.5)
  assert.equal(cleanPositionPrefs({ posSpread: 10 }).posSpread, 10)
})

test('positionSetup: ready carries the spread', () => {
  const s = positionSetup('AAPL', 'USD', 'en', prefs({ posSpread: 0.2 }))
  assert.equal(s.kind === 'ready' && s.spread, 0.2)
})

test('cleanPositionPrefs keeps only valid single rate entries', () => {
  const good = { rate: 1.1, at: 1000, source: 'Binance' }
  const c = cleanPositionPrefs({
    fxRates: {
      ok: good,
      yahoo: { ...good, source: 'Yahoo' },
      str: { ...good, rate: '1.1' },
      neg: { ...good, rate: -1 },
      nan: { ...good, rate: NaN },
      noAt: { rate: 1.1, source: 'Binance' },
      src: { ...good, source: 'Kraken' },
      notObj: 5
    },
    fxManual: { ok: 0.9, str: '0.9', neg: -1, nan: NaN, obj: { v: 1 }, zero: 0 }
  })
  assert.deepEqual(Object.keys(c.fxRates), ['ok', 'yahoo'])
  assert.deepEqual(c.fxManual, { ok: 0.9 })
})
