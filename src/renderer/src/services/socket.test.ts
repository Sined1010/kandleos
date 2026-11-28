import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { socket } from './socket.ts'

/** A WebSocket stand-in: every new one is kept, the test opens or drops it; what the app sends is kept too. */
class FakeSocket {
  static all: FakeSocket[] = []
  static OPEN = 1
  readyState = 0
  sent: string[] = []
  onopen?: () => void
  onmessage?: (e: { data: string }) => void
  onclose?: () => void
  constructor() {
    FakeSocket.all.push(this)
  }
  send(data: string) {
    this.sent.push(data)
  }
  close() {}
  open() {
    this.readyState = 1
    this.onopen!()
  }
}

test('a socket that keeps failing waits longer each time (3 s doubling to 60 s), and from 3 s again once the server answered', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const stop = socket('wss://x', () => {})
  const waits: number[] = []
  for (let i = 0; i < 7; i++) {
    const before = FakeSocket.all.length
    FakeSocket.all.at(-1)!.onclose!()
    let waited = 0
    while (FakeSocket.all.length === before) {
      mock.timers.tick(1000)
      waited += 1000
    }
    waits.push(waited)
  }
  assert.deepEqual(waits, [3000, 6000, 12000, 24000, 48000, 60000, 60000])
  FakeSocket.all.at(-1)!.onopen!()
  FakeSocket.all.at(-1)!.onmessage!({ data: '{}' })
  FakeSocket.all.at(-1)!.onclose!()
  mock.timers.tick(3000)
  assert.equal(FakeSocket.all.length, 9)
  stop()
  mock.timers.reset()
})

test('onOpen says whether the socket opened again after a drop, so a gap can be filled', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const opens: boolean[] = []
  const stop = socket('wss://x', () => {}, (_ws, again) => void opens.push(again))
  FakeSocket.all[0].onopen!()
  FakeSocket.all[0].onclose!()
  mock.timers.tick(3000)
  FakeSocket.all[1].onopen!()
  assert.deepEqual(opens, [false, true])
  stop()
  mock.timers.reset()
})

const PROBE = { method: 'LIST_SUBSCRIPTIONS', id: 7 }
const WATCH = { silence: 30_000, probe: PROBE }
const answer = (s: FakeSocket) => s.onmessage!({ data: JSON.stringify({ result: [], id: 7 }) })

test('a watched socket asks after 30 s of silence and stays when the server answers, the answer not passed on', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const got: unknown[] = []
  const stop = socket('wss://x', (m) => void got.push(m), undefined, undefined, WATCH)
  const s = FakeSocket.all[0]
  s.open()
  // A quiet pair (Binance sends only on trades): asked every 30 s, answered, kept for an hour.
  for (let i = 0; i < 120; i++) {
    mock.timers.tick(30_000)
    answer(s)
  }
  assert.equal(s.sent.length, 120)
  assert.deepEqual(JSON.parse(s.sent[0]), PROBE)
  assert.equal(FakeSocket.all.length, 1)
  assert.deepEqual(got, [])
  // Real messages still arrive, and they count as life too: no question while it talks.
  s.onmessage!({ data: '{"k":1}' })
  mock.timers.tick(20_000)
  s.onmessage!({ data: '{"k":2}' })
  mock.timers.tick(20_000)
  assert.deepEqual(got, [{ k: 1 }, { k: 2 }])
  assert.equal(s.sent.length, 120)
  stop()
  mock.timers.reset()
})

test('a watched socket that does not answer is dropped and replaced; one that never opens too, with a growing wait', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const drops: number[] = []
  const stop = socket('wss://x', () => {}, undefined, () => void drops.push(FakeSocket.all.length), WATCH)
  FakeSocket.all[0].open()
  const lateClose = FakeSocket.all[0].onclose!
  // Asked after 30 s, no answer within 30 s more: dropped without any close event, new one after 3 s.
  mock.timers.tick(30_000)
  assert.equal(FakeSocket.all[0].sent.length, 1)
  mock.timers.tick(30_000)
  assert.deepEqual(drops, [1])
  mock.timers.tick(3000)
  assert.equal(FakeSocket.all.length, 2)
  // A late close event of the dead one changes nothing.
  lateClose()
  assert.deepEqual(drops, [1])
  // One that never opens cannot be asked: dropped after 30 s, and the wait grows (6 s now).
  mock.timers.tick(30_000)
  assert.deepEqual(drops, [1, 2])
  assert.equal(FakeSocket.all[1].sent.length, 0)
  mock.timers.tick(5000)
  assert.equal(FakeSocket.all.length, 2)
  mock.timers.tick(1000)
  assert.equal(FakeSocket.all.length, 3)
  // Stopped: no timer opens another one.
  stop()
  mock.timers.tick(300_000)
  assert.equal(FakeSocket.all.length, 3)
  mock.timers.reset()
})

test('without a watch a quiet socket stays and is never asked: Finnhub sends nothing while the market is closed', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const stop = socket('wss://x', () => {})
  FakeSocket.all[0].open()
  mock.timers.tick(3_600_000)
  assert.equal(FakeSocket.all.length, 1)
  assert.equal(FakeSocket.all[0].sent.length, 0)
  stop()
  mock.timers.reset()
})

test('a server that accepts but never answers gets the growing wait, not a new socket every minute', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  FakeSocket.all = []
  ;(globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket
  const at: number[] = []
  let now = 0
  const stop = socket('wss://x', () => {}, () => void at.push(now), undefined, WATCH)
  for (let i = 0; i < 4; i++) {
    FakeSocket.all.at(-1)!.open()
    const before = FakeSocket.all.length
    while (FakeSocket.all.length === before) {
      mock.timers.tick(1000)
      now += 1000
    }
  }
  // Each round: 30 s silence, question, 30 s without answer, then 3, 6, 12 s wait.
  assert.deepEqual(at, [0, 63_000, 129_000, 201_000])
  stop()
  mock.timers.reset()
})
