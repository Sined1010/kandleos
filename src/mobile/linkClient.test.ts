import test from 'node:test'
import assert from 'node:assert/strict'
import type { Http, HttpInit } from '../data/http.ts'
import { fromB64url, openEnvelope, sealEnvelope, toB64url, type Envelope, type PairingCode } from '../shared/link.ts'
import { createLinkClient, type Pairing } from './linkClient.ts'

const devKey = new Uint8Array(32).fill(3)
const paired: Pairing = { pcId: 'pc', pcName: 'Desktop', addrs: ['10.0.0.1', '10.0.0.2'], port: 47321, deviceId: 'dev', key: toB64url(devKey), lastCtr: 0 }

/** A fake PC: answers hello on the addresses in `up`, records every request. */
function fakePc(up: string[], answer: (env: Envelope) => Promise<unknown> = async (env) => {
  const o = await openEnvelope(devKey, env, 0, 'req')
  return o.ok ? sealEnvelope(devKey, 'dev', { ctr: o.body.ctr, res: { pcNow: 1 } }, 'res') : null
}) {
  const calls: string[] = []
  const http: Http = async (url: string, init: HttpInit) => {
    calls.push(url)
    if (!up.some((a) => url.includes(a))) throw new Error('unreachable')
    const out = await answer(JSON.parse(init.body!))
    return { status: 200, ok: true, json: async () => out, text: async () => JSON.stringify(out), setCookies: [] }
  }
  return { http, calls }
}

function client(http: Http, start: Pairing | null = paired) {
  let stored = start
  let removed = 0
  const c = createLinkClient({
    http,
    load: async () => stored,
    save: async (p) => void (stored = p),
    onRemoved: async () => {
      removed++
      stored = null
    }
  })
  return { c, stored: () => stored, removed: () => removed }
}

test('call falls back to the next address and remembers the one that answered', async () => {
  const pc = fakePc(['10.0.0.2'])
  const { c, stored } = client(pc.http)
  assert.deepEqual(await c.call('hello'), { pcNow: 1 })
  assert.deepEqual(pc.calls, ['http://10.0.0.1:47321/k', 'http://10.0.0.2:47321/k'])
  assert.deepEqual(stored()!.addrs, ['10.0.0.2', '10.0.0.1'])
  assert.ok(stored()!.lastCtr > 0)
})

test('no address answers → offline', async () => {
  const { c } = client(fakePc([]).http)
  await assert.rejects(c.call('hello'), /offline/)
})

test('a sealed "removed" unpairs exactly once and stops all further requests', async () => {
  const pc = fakePc(['10.0.0.1'], async (env) => {
    const o = await openEnvelope(devKey, env, 0, 'req')
    return sealEnvelope(devKey, 'dev', { ctr: o.ok ? o.body.ctr : 0, error: 'removed' }, 'res')
  })
  const { c, removed } = client(pc.http)
  await assert.rejects(c.call('hello'), /removed/)
  await assert.rejects(c.call('hello'), /not-paired/)
  assert.equal(removed(), 1)
  assert.equal(pc.calls.length, 1)
})

test('a plaintext "unknown-device" (another PC on the old address, or a forger) does not unpair', async () => {
  const pc = fakePc(['10.0.0.1'], async () => ({ error: 'unknown-device' }))
  const { c, removed, stored } = client(pc.http)
  await assert.rejects(c.call('hello'), /offline/)
  assert.equal(removed(), 0)
  assert.ok(stored())
})

test('a reply that does not belong to the request (wrong counter) is refused', async () => {
  const pc = fakePc(['10.0.0.1'], async (env) => {
    const o = await openEnvelope(devKey, env, 0, 'req')
    return sealEnvelope(devKey, 'dev', { ctr: o.ok ? o.body.ctr + 1 : 0, res: 'forged' }, 'res')
  })
  const { c } = client(pc.http)
  await assert.rejects(c.call('hello'), /offline/)
})

test('calls made at the same time go one after another, each with its own counter', async () => {
  // Like the real PC: a counter not above the last one gets no answer.
  let last = 0
  const pc = fakePc(['10.0.0.1'], async (env) => {
    const o = await openEnvelope(devKey, env, last, 'req')
    if (!o.ok) return null
    last = o.body.ctr
    return sealEnvelope(devKey, 'dev', { ctr: o.body.ctr, res: o.body.op }, 'res')
  })
  const { c } = client(pc.http)
  assert.deepEqual(await Promise.all([c.call('hello'), c.call('keys'), c.call('sync')]), ['hello', 'keys', 'sync'])
})

test('a failed call does not block the next one', async () => {
  let up = false
  const pc = fakePc(['10.0.0.1'], async (env) => {
    const o = await openEnvelope(devKey, env, 0, 'req')
    return up && o.ok ? sealEnvelope(devKey, 'dev', { ctr: o.body.ctr, res: 'ok' }, 'res') : null
  })
  const { c } = client(pc.http)
  await assert.rejects(c.call('hello'), /offline/)
  up = true
  assert.equal(await c.call('hello'), 'ok')
})

test('pair stores the device key from the PC and returns the stock keys', async () => {
  const pairKey = new Uint8Array(32).fill(9)
  const code: PairingCode = { v: 1, pc: 'pc', name: 'Desktop', addrs: ['192.168.1.2'], port: 47321, key: toB64url(pairKey), exp: 0 }
  const keys = { finnhub: 'fh', alpaca: null, stockSource: 'yahoo', yahooExtra: false }
  const pc = fakePc(['192.168.1.2'], async (env) => {
    const o = await openEnvelope(pairKey, env, 0, 'req')
    if (!o.ok || o.body.op !== 'pair' || o.body.name !== 'Pixel 8') return null
    return sealEnvelope(pairKey, 'pair', { ctr: o.body.ctr, deviceId: 'dev-9', deviceKey: toB64url(devKey), pcId: 'pc', pcName: 'Desktop', keys }, 'res')
  })
  const { c, stored } = client(pc.http, null)
  const out = await c.pair(code, 'Pixel 8')
  assert.deepEqual(out.keys, keys)
  assert.equal(stored()!.deviceId, 'dev-9')
  assert.deepEqual(fromB64url(stored()!.key), devKey)
})

test('call hands its time limit to http; without one it is 4 s', async () => {
  const pc = fakePc(['10.0.0.1'])
  const limits: (number | undefined)[] = []
  const http: Http = (url, init) => {
    limits.push(init.timeoutMs)
    return pc.http(url, init)
  }
  const { c } = client(http)
  await c.call('forecast', 1, 120_000)
  await c.call('hello')
  assert.deepEqual(limits, [120_000, 4000])
})

test('an address that never finishes its reply is given up after twice the time limit, and the queue goes on', async () => {
  const pc = fakePc(['10.0.0.2'])
  const http: Http = (url, init) => (url.includes('10.0.0.1') ? new Promise(() => {}) : pc.http(url, init))
  const { c } = client(http)
  const t0 = Date.now()
  assert.deepEqual(await c.call('hello', undefined, 20), { pcNow: 1 })
  assert.ok(Date.now() - t0 < 1000)
  // The address that answered moved to the front, so the next call does not wait at all.
  assert.deepEqual(await c.call('hello', undefined, 20), { pcNow: 1 })
})

// R1: the PC does not count agents.job, so the app may reuse the background check's counter (phone clock set back).
// The op stamped into the reply keeps a recorded agents.job answer from passing as the answer to another op.
const stamped = (op: string) => async (env: Envelope) => {
  const o = await openEnvelope(devKey, env, 0, 'req')
  return o.ok ? sealEnvelope(devKey, 'dev', { ctr: o.body.ctr, op, res: { pcNow: 1 } }, 'res') : null
}

test('a reply stamped for another op is no answer', async () => {
  const { c } = client(fakePc(['10.0.0.1', '10.0.0.2'], stamped('agents.job')).http)
  await assert.rejects(c.call('keys'), /offline/)
})

test('a reply stamped for this op is the answer; an unstamped one (PC 1.0.1) still is', async () => {
  assert.deepEqual(await client(fakePc(['10.0.0.1'], stamped('keys')).http).c.call('keys'), { pcNow: 1 })
  assert.deepEqual(await client(fakePc(['10.0.0.1']).http).c.call('keys'), { pcNow: 1 })
})

// A code for the already paired PC is unchecked (anyone can make one): its addresses count only once they answer sealed (08.12. audit).
test('learn asks only the new addresses; the one that answers sealed goes in front, the old ones all stay', async () => {
  const pc = fakePc(['10.0.0.9'])
  const { c, stored } = client(pc.http)
  await c.learn(['10.0.0.9', '10.0.0.8'])
  assert.deepEqual(pc.calls, ['http://10.0.0.9:47321/k'])
  assert.deepEqual(stored()!.addrs, ['10.0.0.9', '10.0.0.1', '10.0.0.2'])
})

test('learn keeps addresses that do not answer sealed out of the pairing', async () => {
  const { c, stored } = client(fakePc(['10.0.0.1', 'evil.example'], async () => ({ forged: true })).http)
  await assert.rejects(c.learn(['evil.example']), /offline/)
  assert.deepEqual(stored()!.addrs, ['10.0.0.1', '10.0.0.2'])
})

test('the address list stays at 8 at most, the one that just answered first', async () => {
  const many = { ...paired, addrs: ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4', '10.0.0.5', '10.0.0.6', '10.0.0.7', '10.0.0.8'] }
  const { c, stored } = client(fakePc(['10.0.0.9']).http, many)
  await c.learn(['10.0.0.9'])
  assert.deepEqual(stored()!.addrs, ['10.0.0.9', ...many.addrs.slice(0, 7)])
})
