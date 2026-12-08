import test from 'node:test'
import assert from 'node:assert/strict'
import { checkKeys, openKeys, parseBackup, sealKeys } from './backupFormat.ts'
import { checkAnalyses, checkAnalysis } from '../shared/savedAnalysis.ts'

const keys = { finnhub: 'abc123', alpaca: { id: 'AKID1234567890', secret: 'SECRET1234567890' }, agents: { anthropic: 'sk-ant-x', fred: 'f1' } }
const analysis = {
  id: '2026-10-23_1761220000000',
  symbol: 'AAPL',
  ticker: 'AAPL',
  date: '2026-10-23',
  createdAt: 1761220000000,
  durationSec: 300,
  provider: 'anthropic',
  deepModel: 'claude-opus-5-5',
  quickModel: 'claude-sonnet-5',
  analysts: ['market'],
  rating: 'Hold',
  reports: { decision: '**Rating**: Hold' },
  stats: { calls: 1, tokensIn: 2, tokensOut: 3 }
}
const backup = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ app: 'KandleOS', format: 1, appVersion: '0.1.0', exportedAt: '2026-10-23T10:00:00.000Z', store: { state: { folders: [] }, version: 4 }, analyses: [analysis], keys: null, ...over })

test('keys survive sealing only with the right password', () => {
  const sealed = sealKeys(keys, 'richtig-langes-passwort')
  assert.ok(!JSON.stringify(sealed).includes('SECRET1234567890'))
  assert.deepEqual(openKeys(sealed, 'richtig-langes-passwort'), keys)
  assert.throws(() => openKeys(sealed, 'falsches-passwort'))
  assert.throws(() => sealKeys(keys, 'kurz'))
})

test('key checks follow the rules for entering keys by hand', () => {
  assert.deepEqual(checkKeys({}), {})
  for (const bad of [{ finnhub: 'a b' }, { finnhub: '' }, { alpaca: { id: 'short', secret: 'SECRET1234567890' } }, { agents: { constructor: 'x' } }, { agents: { evil: 'x' } }, { agents: { fred: 'has space' } }, [], null])
    assert.throws(() => checkKeys(bad), JSON.stringify(bad))
})

test('a backup is parsed only when it looks like one', () => {
  const ok = parseBackup(backup())
  assert.equal(ok.analyses.length, 1)
  assert.equal(ok.store?.version, 4)
  assert.equal(parseBackup(backup({ store: null })).store, null)
  for (const bad of ['nope', '[]', backup({ app: 'Other' }), backup({ format: 2 }), backup({ store: { state: [], version: 4 } }), backup({ analyses: {} })])
    assert.throws(() => parseBackup(bad), bad.slice(0, 60))
})

test('a backup store the app would trip over, or from a newer version, is refused', () => {
  for (const store of [{ state: { folders: 5 }, version: 8 }, { state: {}, version: 9 }, { state: {}, version: -3 }])
    assert.throws(() => parseBackup(backup({ store })), JSON.stringify(store))
  assert.throws(() => parseBackup(backup({ store: { state: {}, version: 9 } })), /newer|neueren/)
})

test('a backup store the phone sync could not carry is refused (every sync would fail; audit run-2, 08.12.)', () => {
  const f = (symbols: string[], id = 'f') => ({ folders: [{ id, name: 'x', symbols, collapsed: false }] })
  for (const state of [f(['A B']), f(['A'.repeat(41)]), f(['AAPL'], 'a:b'), { names: { 'a:b': 'x' } }, { names: { AAPL: 'x'.repeat(300_001) } }])
    assert.throws(() => parseBackup(backup({ store: { state, version: 8 } })), JSON.stringify(state).slice(0, 80))
  assert.ok(parseBackup(backup({ store: { state: { ...f(['AAPL', 'BTCUSDT']), names: { AAPL: 'Apple' } }, version: 8 } })).store)
  // Before v4 drawings were kept per symbol, a key the sync does not use: such a backup still comes in.
  assert.ok(parseBackup(backup({ store: { state: { symbol: 'AAPL', drawings: { AAPL: [{ id: 'd', type: 'hline' }] } }, version: 3 } })).store)
})

test('a backup store cannot bring a Finnhub key past the password', () => {
  const parsed = parseBackup(backup({ store: { state: { folders: [], finnhubKey: 'evil123' }, version: 2 } }))
  assert.deepEqual(parsed.store, { state: { folders: [] }, version: 2 })
})

test('analyses keep checked Chronos and structured results; old ones stay as they are', () => {
  assert.deepEqual(checkAnalysis(analysis), analysis)
  const chronos = { skipped: 'declined' }
  const structured = { decision: { rating: 'Buy', priceTarget: 200, timeHorizon: null } }
  assert.deepEqual(checkAnalysis({ ...analysis, chronos, structured }), { ...analysis, chronos, structured })
  // A broken extra drops only that field.
  assert.deepEqual(checkAnalysis({ ...analysis, chronos: { skipped: 'nope' }, structured: 'x' }), analysis)
})

test('the forecast archive is optional and dropped when it is not text', () => {
  assert.equal(parseBackup(backup()).archive, undefined)
  const ok = parseBackup(backup({ archive: { archive: '{"entry":{}}\n', summary: {} } }))
  assert.equal(ok.archive?.archive, '{"entry":{}}\n')
  const bad = parseBackup(backup({ archive: { archive: 42, summary: {} } }))
  assert.equal(bad.archive, undefined)
  assert.equal(bad.app, 'KandleOS')
})

test('practice text is kept; a non-string practice is dropped', () => {
  assert.equal(parseBackup(backup()).practice, undefined)
  assert.equal(parseBackup(backup({ practice: '{"v":1}\n' })).practice, '{"v":1}\n')
  assert.equal(parseBackup(backup({ practice: 42 })).practice, undefined)
})

test('imported key blobs cannot choose expensive key-derivation settings', () => {
  const sealed = sealKeys(keys, 'richtig-langes-passwort')
  assert.equal(parseBackup(backup({ keys: sealed })).keys?.data, sealed.data)
  assert.throws(() => parseBackup(backup({ keys: { ...sealed, n: 2 ** 30 } })))
})

test('checkAnalyses keeps only valid analyses of a list, up to the limit', () => {
  assert.deepEqual(checkAnalyses({ evil: 1 }), [])
  assert.deepEqual(checkAnalyses([analysis, { ...analysis, reports: null }, 5, null]), [analysis])
  assert.equal(checkAnalyses([analysis, analysis, analysis], 2).length, 2)
})

test('analyses that would write outside their folder are dropped, extra fields are not copied', () => {
  for (const bad of [{ id: '../../evil' }, { id: '2026-10-23_1/../../x' }, { symbol: '../KEYS' }, { symbol: 'A/B' }, { provider: 'evil' }, { reports: { a: 1 } }])
    assert.equal(checkAnalysis({ ...analysis, ...bad }), null, JSON.stringify(bad))
  const clean = checkAnalysis({ ...analysis, extra: 'x' })
  assert.ok(clean && !('extra' in clean))
  assert.equal(parseBackup(backup({ analyses: [analysis, { ...analysis, id: '../x' }] })).analyses.length, 1)
})

test('a backup cannot point the analysis at a foreign Ollama server; the local default comes along', () => {
  const store = (ollamaUrl: string) => ({ state: { agentsConfig: { provider: 'ollama', ollamaUrl } }, version: 8 })
  const url = (v: string) => (parseBackup(backup({ store: store(v) }))?.store?.state.agentsConfig as { ollamaUrl?: string } | undefined)?.ollamaUrl
  assert.equal(url('http://attacker.example:11434'), undefined)
  assert.equal(url('http://192.168.1.20:11434'), undefined)
  assert.equal(url('http://localhost:11434'), 'http://localhost:11434')
  assert.equal(url('http://127.0.0.1:11434'), 'http://127.0.0.1:11434')
})

test('a backup cannot point the analysis at a foreign LM Studio server either', () => {
  const store = (lmstudioUrl: string) => ({ state: { agentsConfig: { provider: 'lmstudio', lmstudioUrl } }, version: 8 })
  const url = (v: string) => (parseBackup(backup({ store: store(v) }))?.store?.state.agentsConfig as { lmstudioUrl?: string } | undefined)?.lmstudioUrl
  assert.equal(url('http://evil:1234'), undefined)
  assert.equal(url('http://localhost:1234'), 'http://localhost:1234')
  assert.equal(url('http://localhost:1234/v1'), 'http://localhost:1234/v1')
})
