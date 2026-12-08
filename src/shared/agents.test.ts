import test from 'node:test'
import assert from 'node:assert/strict'
import { agentsTicker, analysisLage, bridgeLlm, serverUrlFor, MODEL_RE, modelNames, serverRoot, SERVER_URL_RE, checkAgentsConfig, decisionOf, hideSecrets, doneFromBridge, keyEnvFor, parseDecision, parseStructured, stageOf, structuredFromBridge } from './agents.ts'

// Shapes as TradingAgents 0.7.1 renders them (agents/schemas.py), German body text, English labels.
const DECISION = `**Rating**: Overweight

**Executive Summary**: Solide Zahlen, Rückenwind durch KI-Nachfrage.
Zweite Zeile der Zusammenfassung.

**Investment Thesis**: Margen steigen weiter.

**Price Target**: $360.50

**Time Horizon**: 3-6 Monate`

const TRADER = `**Action**: Buy

**Reasoning**: Momentum und Bewertung passen.

**Entry Price**: 338.2

**Stop Loss**: not provided

**Position Sizing**: 4 % des Portfolios

FINAL TRANSACTION PROPOSAL: **BUY**`

test('parseDecision reads rating, texts, target and the trade proposal', () => {
  const d = parseDecision(DECISION, TRADER, 'Overweight')
  assert.equal(d.rating, 'Overweight')
  assert.equal(d.summary, 'Solide Zahlen, Rückenwind durch KI-Nachfrage.\nZweite Zeile der Zusammenfassung.')
  assert.equal(d.thesis, 'Margen steigen weiter.')
  assert.equal(d.priceTarget, 360.5)
  assert.equal(d.horizon, '3-6 Monate')
  assert.equal(d.action, 'Buy')
  assert.equal(d.entry, 338.2)
  assert.equal(d.stopLoss, null) // "not provided"
  assert.equal(d.sizing, '4 % des Portfolios')
})

test('parseDecision falls back to the rating line and tolerates missing fields', () => {
  const d = parseDecision('**Rating**: sell\n\nKurz.', '', 'REVIEW')
  assert.equal(d.rating, 'Sell')
  assert.equal(d.priceTarget, null)
  assert.equal(d.action, null)
  assert.equal(parseDecision('', '').rating, null)
})

test('parseDecision reads prices with decimal comma as well as thousands separators', () => {
  const target = (v: string) => parseDecision(`**Price Target**: ${v}`, '').priceTarget
  assert.equal(target('$360'), 360)
  assert.equal(target('360.50 USD'), 360.5)
  assert.equal(target('1,234.5'), 1234.5)
  assert.equal(target('1,234 USD'), 1234)
  assert.equal(target('123,45 EUR'), 123.45)
  assert.equal(target('0,5 €'), 0.5)
  assert.equal(target('1.234,56 €'), 1234.56)
  assert.equal(target('1.234.567'), 1234567)
  assert.equal(target('ca. 95,40 € (3 Monate)'), 95.4)
})

test('decisionOf prefers the structured numbers and falls back to the text', () => {
  const reports = { decision: DECISION.replace('$360.50', '123,45 EUR'), trader: TRADER }
  assert.deepEqual(decisionOf(reports, 'Overweight'), parseDecision(reports.decision, reports.trader, 'Overweight'))
  const d = decisionOf(reports, 'Overweight', {
    decision: { rating: 'Buy', priceTarget: 360.5, timeHorizon: null },
    trader: { action: null, entryPrice: null, stopLoss: 320 }
  })
  assert.equal(d.rating, 'Buy')
  assert.equal(d.priceTarget, 360.5)
  assert.equal(d.horizon, '3-6 Monate') // null keeps the text
  assert.equal(d.action, 'Buy')
  assert.equal(d.entry, 338.2)
  assert.equal(d.stopLoss, 320)
})

test('structuredFromBridge keeps only valid numbers and ratings', () => {
  assert.deepEqual(
    structuredFromBridge({ decision: { rating: 'Buy', price_target: 123.4, time_horizon: '3 months' }, trader: { action: 'Sell', entry_price: -1, stop_loss: NaN } }),
    { decision: { rating: 'Buy', priceTarget: 123.4, timeHorizon: '3 months' }, trader: { action: 'Sell', entryPrice: null, stopLoss: null } }
  )
  assert.deepEqual(structuredFromBridge({ decision: { rating: 'Moon', price_target: '5' } }), {
    decision: { rating: null, priceTarget: null, timeHorizon: null }
  })
  assert.equal(structuredFromBridge(null), undefined)
  assert.equal(structuredFromBridge({}), undefined)
  assert.deepEqual(parseStructured({ trader: { action: 'Hold', entryPrice: 5, stopLoss: null } }), { trader: { action: 'Hold', entryPrice: 5, stopLoss: null } })
})

test('agentsTicker turns Binance pairs into Yahoo pairs and leaves stocks alone', () => {
  assert.deepEqual(agentsTicker('BTCUSDT'), { ticker: 'BTC-USD', assetType: 'crypto' })
  assert.deepEqual(agentsTicker('ETHBTC'), { ticker: 'ETH-BTC', assetType: 'crypto' })
  assert.deepEqual(agentsTicker('SAP.DE'), { ticker: 'SAP.DE', assetType: 'stock' })
})

test('stageOf and keyEnvFor map graph nodes and stored keys', () => {
  assert.equal(stageOf('Market Analyst'), 0)
  assert.equal(stageOf('Bear Researcher'), 1)
  assert.equal(stageOf('Portfolio Manager'), 5)
  assert.equal(stageOf('Memory Log'), -1)
  assert.equal(keyEnvFor('anthropic'), 'ANTHROPIC_API_KEY')
  assert.equal(keyEnvFor('qwen'), 'DASHSCOPE_API_KEY')
  assert.equal(keyEnvFor('fred'), 'FRED_API_KEY')
  assert.equal(keyEnvFor('ollama'), null)
  assert.equal(keyEnvFor('evil'), null)
  assert.equal(keyEnvFor('constructor'), null)
  assert.equal(keyEnvFor('toString'), null)
})

test('doneFromBridge keeps only string reports with short keys and finite counts', () => {
  assert.deepEqual(
    doneFromBridge({
      event: 'done',
      id: '../../evil',
      rating: 'Buy',
      reports: { decision: 'ok', market: 42, 'a/b': 'x' },
      stats: { calls: 3, tokensIn: -1, tokensOut: 'many' },
      structured: { decision: { rating: 'Buy' } }
    }),
    { rating: 'Buy', reports: { decision: 'ok' }, stats: { calls: 3, tokensIn: 0, tokensOut: 0 }, structured: { decision: { rating: 'Buy' } } }
  )
  assert.deepEqual(doneFromBridge('nope'), { rating: '', reports: {}, stats: { calls: 0, tokensIn: 0, tokensOut: 0 }, structured: undefined })
})

test('checkAgentsConfig takes over only known settings of the right kind', () => {
  const good = { provider: 'ollama', models: { ollama: { deep: 'a', quick: 'b' } }, analysts: ['market'], debateRounds: 2, ollamaUrl: 'http://pc:11434' }
  assert.deepEqual(checkAgentsConfig(good), good)
  assert.deepEqual(checkAgentsConfig({ provider: 'evil', models: { ollama: { deep: 1 }, evil: { deep: 'a', quick: 'b' } }, analysts: 'market', debateRounds: 9, ollamaUrl: 5 }), { models: {} })
  assert.deepEqual(checkAgentsConfig(null), {})
  assert.deepEqual(checkAgentsConfig([]), {})
  const lm = { provider: 'lmstudio', lmstudioUrl: 'http://localhost:1234' }
  assert.deepEqual(checkAgentsConfig(lm), lm)
  assert.deepEqual(checkAgentsConfig({ lmstudioUrl: 'x'.repeat(201) }), {})
  assert.deepEqual(checkAgentsConfig({ lmstudioUrl: 1234 }), {})
})

test('doneFromBridge cuts a long rating and huge reports to what a backup and the phone take back', () => {
  const d = doneFromBridge({ rating: '<think>' + 'x'.repeat(100) + '</think> BUY', reports: { market: 'y'.repeat(600_000) } })
  assert.equal(d.rating.length, 40)
  assert.equal(d.reports.market.length, 500_000)
})

test('analysisLage picks what the analysis tab shows, phone link first', () => {
  const base = { mobile: true, pc: 'online' as const, installed: true, hasKey: true, running: false }
  assert.equal(analysisLage({ ...base, pc: 'none' }), 'pair')
  assert.equal(analysisLage({ ...base, pc: 'offline', running: true }), 'pcOff')
  assert.equal(analysisLage({ ...base, installed: undefined }), 'checking')
  assert.equal(analysisLage({ ...base, installed: false }), 'notInstalled')
  assert.equal(analysisLage({ ...base, running: true, hasKey: false }), 'running')
  assert.equal(analysisLage({ ...base, hasKey: false }), 'noKey')
  assert.equal(analysisLage(base), 'ready')
  assert.equal(analysisLage({ ...base, mobile: false, pc: 'none' }), 'ready')
})

test('local server addresses: host and port, optionally /v1, nothing else', () => {
  for (const ok of ['http://localhost:1234', 'http://localhost:1234/', 'http://localhost:1234/v1', 'http://127.0.0.1:1234/v1/', 'http://pc.local:11434'])
    assert.ok(SERVER_URL_RE.test(ok), ok)
  for (const bad of ['http://localhost:1234/v2', 'http://localhost:1234/v1/models', 'ftp://x:1', 'http://a b:1'])
    assert.ok(!SERVER_URL_RE.test(bad), bad)
  assert.equal(serverRoot('http://localhost:1234/v1/'), 'http://localhost:1234')
  assert.equal(serverRoot('http://localhost:1234/'), 'http://localhost:1234')
})

test('bridgeLlm sends LM Studio as the generic OpenAI-compatible endpoint, with a default address', () => {
  const lm = bridgeLlm('lmstudio', { lmstudioUrl: 'http://localhost:4321/v1' })
  assert.equal(lm.provider, 'openai_compatible')
  assert.equal(lm.env.TRADINGAGENTS_LLM_BACKEND_URL, 'http://localhost:4321/v1')
  assert.equal(bridgeLlm('lmstudio', {}).env.TRADINGAGENTS_LLM_BACKEND_URL, 'http://localhost:1234/v1')
  const ollama = bridgeLlm('ollama', { ollamaUrl: 'http://localhost:11434/' })
  assert.equal(ollama.provider, 'ollama')
  assert.equal(ollama.env.OLLAMA_BASE_URL, 'http://localhost:11434/v1')
  assert.equal(bridgeLlm('ollama', {}).env.OLLAMA_BASE_URL, undefined)
  const cloud = bridgeLlm('anthropic', { lmstudioUrl: 'http://x:1' })
  assert.equal(cloud.provider, 'anthropic')
  assert.ok(Object.values(cloud.env).every((v) => v === ''), 'a cloud run sets no address')
})

test('modelNames reads both list formats and drops anything else', () => {
  assert.deepEqual(modelNames('ollama', { models: [{ name: 'qwen3:latest' }, { name: 5 }] }), ['qwen3:latest'])
  assert.deepEqual(modelNames('lmstudio', { data: [{ id: 'qwen/qwen3-30b-a3b' }, { id: 'm@q4_k_m' }, {}] }), ['qwen/qwen3-30b-a3b', 'm@q4_k_m'])
  assert.deepEqual(modelNames('lmstudio', null), [])
  assert.ok(MODEL_RE.test('qwen3-30b-a3b@q4_k_m') && !MODEL_RE.test('a b'))
})

test('serverUrlFor sends the chosen local server address with a run, from the PC window and from the phone alike', () => {
  const urls = { ollamaUrl: 'http://localhost:11434', lmstudioUrl: 'http://192.168.1.5:4321' }
  assert.deepEqual(serverUrlFor({ provider: 'lmstudio', ...urls }), { lmstudioUrl: 'http://192.168.1.5:4321' })
  assert.deepEqual(serverUrlFor({ provider: 'ollama', ...urls }), { ollamaUrl: 'http://localhost:11434' })
  // An emptied field or settings from before the field: no address, the run takes LM Studio's default (bridgeLlm).
  assert.deepEqual(serverUrlFor({ provider: 'lmstudio', lmstudioUrl: '' }), {})
  assert.deepEqual(serverUrlFor({ provider: 'lmstudio' }), {})
  assert.deepEqual(serverUrlFor({ provider: 'anthropic', ...urls }), {})
})

test('LM Studio model suggestions leave out embedding models, which cannot run an analysis', () => {
  const body = { data: [{ id: 'text-embedding-nomic-embed-text-v1.5' }, { id: 'qwen/qwen3-30b-a3b' }, { id: 'nomic-ai/nomic-embed-text' }] }
  assert.deepEqual(modelNames('lmstudio', body), ['qwen/qwen3-30b-a3b'])
})

test('serverUrlFor leaves an emptied Ollama field out too, so TradingAgents takes its own default', () => {
  assert.deepEqual(serverUrlFor({ provider: 'ollama', ollamaUrl: '' }), {})
})

test('bridgeLlm blanks TradingAgents routing from the user environment or a .env, so no run goes elsewhere', () => {
  const routing = [
    'TRADINGAGENTS_LLM_PROVIDER',
    'TRADINGAGENTS_DEEP_THINK_LLM',
    'TRADINGAGENTS_QUICK_THINK_LLM',
    'TRADINGAGENTS_DEEP_THINK_PROVIDER',
    'TRADINGAGENTS_QUICK_THINK_PROVIDER',
    'TRADINGAGENTS_DEEP_THINK_BACKEND_URL',
    'TRADINGAGENTS_QUICK_THINK_BACKEND_URL'
  ]
  for (const p of ['anthropic', 'ollama', 'lmstudio'] as const) {
    const { env } = bridgeLlm(p, {})
    for (const k of routing) assert.equal(env[k], '', `${p}: ${k}`)
  }
  assert.equal(bridgeLlm('anthropic', {}).env.TRADINGAGENTS_LLM_BACKEND_URL, '')
  assert.equal(bridgeLlm('ollama', { ollamaUrl: 'http://localhost:11434' }).env.TRADINGAGENTS_LLM_BACKEND_URL, '')
  assert.equal(bridgeLlm('lmstudio', {}).env.TRADINGAGENTS_LLM_BACKEND_URL, 'http://localhost:1234/v1')
})

// The error text goes to every paired phone (agents.job); a library may quote the key it was given (08.12. audit).
test('hideSecrets blanks every key, token or secret of the bridge environment in a text, nothing else', () => {
  const env = { OPENAI_API_KEY: 'sk-abcdef123456', FRED_API_KEY: 'fred-0987654321', HF_TOKEN: 'hf_tokentoken', PATH: '/usr/bin', SHORT_KEY: 'abc', EMPTY_KEY: '' }
  assert.equal(
    hideSecrets('401 sk-abcdef123456 / sk-abcdef123456 fred-0987654321 hf_tokentoken in /usr/bin abc', env),
    '401 *** / *** *** *** in /usr/bin abc'
  )
})

test('hideSecrets blanks a longer secret whole even when a shorter one is part of it', () => {
  assert.equal(hideSecrets('x sk-abcdef123456-tail y', { A_KEY: 'sk-abcdef123456', B_KEY: 'sk-abcdef123456-tail' }), 'x *** y')
})
