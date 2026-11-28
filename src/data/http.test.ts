import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { t } from '../shared/i18n.ts'
import { fetchHttp, http, netError, setHttp } from './http.ts'

async function serve(handler: (req: IncomingMessage, res: import('node:http').ServerResponse) => void) {
  const server = createServer(handler)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { url, close: () => new Promise<void>((r) => server.close(() => r())) }
}

test('fetchHttp sends the given headers and returns the body', async () => {
  let seen: Record<string, unknown> = {}
  const s = await serve((req, res) => {
    seen = req.headers
    res.end('{"ok":1}')
  })
  try {
    const res = await fetchHttp(s.url, { headers: { 'User-Agent': 'Mozilla/5.0', Cookie: 'a=1' }, timeoutMs: 2000 })
    assert.equal(res.status, 200)
    assert.equal(res.ok, true)
    assert.deepEqual(await res.json(), { ok: 1 })
    assert.equal(seen['user-agent'], 'Mozilla/5.0')
    assert.equal(seen.cookie, 'a=1')
  } finally {
    await s.close()
  }
})

test('fetchHttp lists each Set-Cookie as name=value without attributes', async () => {
  const s = await serve((_req, res) => {
    res.setHeader('Set-Cookie', ['a=1; Path=/; HttpOnly', 'b=2; Secure'])
    res.end('')
  })
  try {
    const res = await fetchHttp(s.url, { timeoutMs: 2000 })
    assert.deepEqual(res.setCookies, ['a=1', 'b=2'])
  } finally {
    await s.close()
  }
})

test('fetchHttp with redirect manual reports the redirect instead of following it', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/next') return res.end('followed')
    res.statusCode = 302
    res.setHeader('Location', '/next')
    res.setHeader('Set-Cookie', 'c=3')
    res.end()
  })
  try {
    const res = await fetchHttp(s.url, { redirect: 'manual', timeoutMs: 2000 })
    assert.equal(res.status, 302)
    assert.deepEqual(res.setCookies, ['c=3'])
  } finally {
    await s.close()
  }
})

test('fetchHttp gives up after the time limit', async () => {
  const s = await serve(() => {})
  try {
    await assert.rejects(fetchHttp(s.url, { timeoutMs: 50 }))
  } finally {
    await s.close()
  }
})

test('a request without any answer fails like fetch: TypeError, a timeout as TimeoutError, offline in plain words', () => {
  const offline = netError('Unable to resolve host "query1.finance.yahoo.com": No address associated with hostname')
  assert.equal(offline.name, 'TypeError')
  assert.equal(offline.message, t('Keine Internetverbindung'))
  assert.equal(netError('socket timeout').name, 'TimeoutError')
  const other = netError('SSL handshake aborted')
  assert.equal(other.name, 'TypeError')
  assert.equal(other.message, 'SSL handshake aborted')
})

test('a failed request is never silent and a slow server is no missing internet (Capacitor sends the Java class as code)', () => {
  const empty = netError('')
  assert.equal(empty.name, 'TypeError')
  assert.equal(empty.message, t('Keine Antwort vom Server'))
  const slow = netError('failed to connect to query1.finance.yahoo.com/1.2.3.4 (port 443) after 10000ms', 'SocketTimeoutException')
  assert.equal(slow.name, 'TimeoutError')
  assert.equal(slow.message, t('Keine Antwort vom Server'))
  assert.equal(netError('', 'UnknownHostException').message, t('Keine Internetverbindung'))
})

test('a 4xx without a body (Android: FileNotFoundException) is an answer, not the source failing', () => {
  assert.equal(netError('https://query1.finance.yahoo.com/v8/finance/chart/NOSUCH', 'FileNotFoundException').name, 'Error')
})

test('"too many requests" (429) pauses that server, 30 s doubling up to 5 min, until it answers normally again', async () => {
  const asked: string[] = []
  let status = 429
  setHttp(async (url) => {
    asked.push(new URL(url).host)
    return { status, ok: status === 200, json: async () => ({}), text: async () => '', setCookies: [] }
  })
  const real = Date.now
  let now = 1_000_000
  Date.now = () => now
  try {
    const yahoo = 'https://query1.finance.yahoo.com/v8/finance/chart/AAPL'
    assert.equal((await http(yahoo, { timeoutMs: 1 })).status, 429)
    // Paused: answered here with 429, without asking; another server is not held up.
    assert.equal((await http(yahoo, { timeoutMs: 1 })).status, 429)
    await http('https://data.alpaca.markets/v2/x', { timeoutMs: 1 })
    assert.deepEqual(asked, ['query1.finance.yahoo.com', 'data.alpaca.markets'])
    now += 30_000
    await http(yahoo, { timeoutMs: 1 }) // asked again, refused again: now 60 s
    now += 59_000
    await http(yahoo, { timeoutMs: 1 })
    assert.equal(asked.filter((h) => h.startsWith('query1')).length, 2)
    now += 1_000
    status = 200
    assert.equal((await http(yahoo, { timeoutMs: 1 })).status, 200)
    status = 429
    await http(yahoo, { timeoutMs: 1 }) // a fresh refusal starts at 30 s again
    now += 30_000
    await http(yahoo, { timeoutMs: 1 })
    assert.equal(asked.filter((h) => h.startsWith('query1')).length, 5)
    for (let i = 0; i < 10; i++) {
      now += 300_000
      await http(yahoo, { timeoutMs: 1 })
    }
    // Capped at 5 min: every 5 min it is asked once.
    assert.equal(asked.filter((h) => h.startsWith('query1')).length, 15)
  } finally {
    Date.now = real
    setHttp(fetchHttp)
  }
})

test('a slow answer to a request sent before the 429 does not lift the new pause', async () => {
  const asked: string[] = []
  setHttp(async (url) => {
    asked.push(url)
    if (url.endsWith('slow')) await new Promise((r) => setTimeout(r, 20))
    const status = url.endsWith('slow') ? 200 : 429
    return { status, ok: status === 200, json: async () => ({}), text: async () => '', setCookies: [] }
  })
  try {
    const y = 'https://query1.finance.yahoo.com/'
    await Promise.all([http(y + 'slow', { timeoutMs: 1 }), http(y + 'fast', { timeoutMs: 1 })])
    assert.equal((await http(y + 'next', { timeoutMs: 1 })).status, 429)
    assert.equal(asked.length, 2)
  } finally {
    setHttp(fetchHttp)
  }
})

test('the pause counts per key: a new Finnhub or Alpaca key is asked at once', async () => {
  let asked = 0
  setHttp(async () => {
    asked++
    return { status: 429, ok: false, json: async () => ({}), text: async () => '', setCookies: [] }
  })
  try {
    const f = 'https://finnhub.io/api/v1/quote?symbol=AAPL'
    await http(f, { headers: { 'X-Finnhub-Token': 'key-a' }, timeoutMs: 1 })
    await http(f, { headers: { 'X-Finnhub-Token': 'key-a' }, timeoutMs: 1 })
    await http(f, { headers: { 'X-Finnhub-Token': 'key-b' }, timeoutMs: 1 })
    await http('https://data.alpaca.markets/v2/x', { headers: { 'APCA-API-KEY-ID': 'a' }, timeoutMs: 1 })
    await http('https://data.alpaca.markets/v2/x', { headers: { 'APCA-API-KEY-ID': 'b' }, timeoutMs: 1 })
    assert.equal(asked, 4)
  } finally {
    setHttp(fetchHttp)
  }
})

test('a clock set back does not stretch the pause', async () => {
  let asked = 0
  setHttp(async () => {
    asked++
    return { status: 429, ok: false, json: async () => ({}), text: async () => '', setCookies: [] }
  })
  const real = Date.now
  let now = 10_000_000
  Date.now = () => now
  try {
    const y = 'https://query1.finance.yahoo.com/x'
    await http(y, { timeoutMs: 1 })
    now -= 3_600_000
    await http(y, { timeoutMs: 1 })
    assert.equal(asked, 2)
  } finally {
    Date.now = real
    setHttp(fetchHttp)
  }
})

test('a pause long over starts again at 30 s, not at its old doubled length', async () => {
  let asked = 0
  setHttp(async () => {
    asked++
    return { status: 429, ok: false, json: async () => ({}), text: async () => '', setCookies: [] }
  })
  const real = Date.now
  let now = 10_000_000
  Date.now = () => now
  try {
    const y = 'https://query1.finance.yahoo.com/x'
    await http(y, { timeoutMs: 1 }) // 30 s
    now += 30_000
    await http(y, { timeoutMs: 1 }) // 60 s
    now += 3_600_000
    await http(y, { timeoutMs: 1 }) // hours later: 30 s again
    now += 30_000
    await http(y, { timeoutMs: 1 })
    assert.equal(asked, 4)
  } finally {
    Date.now = real
    setHttp(fetchHttp)
  }
})
