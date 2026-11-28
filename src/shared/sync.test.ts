import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_INDICATORS } from '../renderer/src/lib/indicatorDefaults.ts'
import {
  answerSync,
  applyUnits,
  capTabs,
  checkSyncRequest,
  cleanIndicators,
  emptySync,
  firstMerge,
  mergeUnits,
  receiveSync,
  sliceOf,
  stampChanges,
  staleSide,
  SYNC_FORMAT,
  unitsOf,
  type SyncSlice
} from './sync.ts'

const indicators = { sma: { on: true, period: 20 } } as unknown as SyncSlice['indicators']
const slice = (over: Partial<SyncSlice> = {}): SyncSlice => ({
  folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT'], collapsed: false }],
  pinned: [],
  names: { BTCUSDT: 'Bitcoin' },
  tabs: [{ id: 't1', symbol: 'BTCUSDT', timeframe: '1h', range: null }],
  drawings: { 't1:BTCUSDT': [{ id: 'd1', type: 'hline', price: 100 }, { id: 'd2', type: 'vline', time: 5 }] },
  charts: [],
  indicators,
  alarms: [{ id: 'a1', symbol: 'BTCUSDT', op: 'above', price: 120, createdAt: 1, checkedUntil: 50 }],
  ...over
})

test('the same content with keys in another order gives the same units', () => {
  const a = unitsOf(slice())
  const b = unitsOf(slice({ alarms: [{ checkedUntil: 50, createdAt: 1, price: 120, op: 'above', symbol: 'BTCUSDT', id: 'a1' }] }))
  assert.deepEqual(a, b)
})

test('moving one drawing changes only its own unit', () => {
  const before = unitsOf(slice())
  const after = unitsOf(slice({ drawings: { 't1:BTCUSDT': [{ id: 'd1', type: 'hline', price: 101 }, { id: 'd2', type: 'vline', time: 5 }] } }))
  const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k])
  assert.deepEqual(changed, ['drawing:t1:BTCUSDT:d1'])
})

test('reordering symbols in a folder changes only that folder order', () => {
  const before = unitsOf(slice())
  const after = unitsOf(slice({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['ETHUSDT', 'BTCUSDT'], collapsed: false }] }))
  const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k])
  assert.deepEqual(changed, ['order:f1'])
})

test('collapsing a folder and an alarm check are per device, not a change', () => {
  const before = unitsOf(slice())
  const after = unitsOf(
    slice({
      folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT'], collapsed: true }],
      alarms: [{ id: 'a1', symbol: 'BTCUSDT', op: 'above', price: 120, createdAt: 1, checkedUntil: 99 }]
    })
  )
  assert.deepEqual(after, before)
})

test('stampChanges stamps changed, new and deleted units, keeps the rest', () => {
  const prev = { a: '1', b: '2', c: '3' }
  const next = { a: '1', b: '20', d: '4' }
  assert.deepEqual(stampChanges(prev, next, { a: 5, b: 5, c: 5 }, 9), { a: 5, b: 9, c: 9, d: 9 })
})

// ── mergeUnits: base = last agreed state, mine = PC, theirs = phone; offset turns phone stamps into PC time ──

const pcU = (over: Partial<SyncSlice> = {}) => unitsOf(slice(over))

test('only the phone changed a unit → the phone version', () => {
  const base = pcU()
  const phone = pcU({ names: { BTCUSDT: 'BTC' } })
  const out = mergeUnits(base, base, phone, {}, { 'name:BTCUSDT': 5 }, 0)
  assert.equal(out['name:BTCUSDT'], '"BTC"')
})

test('both changed the same unit → the later edit wins (PC later)', () => {
  const base = pcU()
  const pc = pcU({ names: { BTCUSDT: 'PC-Name' } })
  const phone = pcU({ names: { BTCUSDT: 'Handy-Name' } })
  assert.equal(mergeUnits(base, pc, phone, { 'name:BTCUSDT': 200 }, { 'name:BTCUSDT': 100 }, 0)['name:BTCUSDT'], '"PC-Name"')
})

test('a PC clock one hour ahead does not decide: the phone edit, really later, wins', () => {
  const base = pcU()
  const pc = pcU({ names: { BTCUSDT: 'PC-Name' } })
  const phone = pcU({ names: { BTCUSDT: 'Handy-Name' } })
  // Real time: PC edited at 1000 s, phone at 2000 s. PC clock is 3600 s ahead, so it stamped 4600.
  assert.equal(mergeUnits(base, pc, phone, { 'name:BTCUSDT': 4600 }, { 'name:BTCUSDT': 2000 }, 3600)['name:BTCUSDT'], '"Handy-Name"')
})

test('phone deletes a drawing the PC changed → the changed drawing stays', () => {
  const base = pcU()
  const pc = pcU({ drawings: { 't1:BTCUSDT': [{ id: 'd1', type: 'hline', price: 150 }, { id: 'd2', type: 'vline', time: 5 }] } })
  const phone = pcU({ drawings: { 't1:BTCUSDT': [{ id: 'd2', type: 'vline', time: 5 }] } })
  const out = mergeUnits(base, pc, phone, { 'drawing:t1:BTCUSDT:d1': 10 }, { 'drawing:t1:BTCUSDT:d1': 20 }, 0)
  assert.equal(out['drawing:t1:BTCUSDT:d1'], pc['drawing:t1:BTCUSDT:d1'])
})

test('the same symbol added to the same folder on both sides ends up once', () => {
  const base = pcU()
  const add = { folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'], collapsed: false }] }
  const out = mergeUnits(base, pcU(add), pcU(add), { 'order:f1': 5 }, { 'order:f1': 6 }, 0)
  assert.deepEqual(JSON.parse(out['order:f1']), ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'])
})

test('a symbol added on the PC and one on the phone are both kept, in the later order', () => {
  const base = pcU()
  const pc = pcU({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'], collapsed: false }] })
  const phone = pcU({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['XRPUSDT', 'BTCUSDT', 'ETHUSDT'], collapsed: false }] })
  const out = mergeUnits(base, pc, phone, { 'order:f1': 5 }, { 'order:f1': 6 }, 0)
  assert.deepEqual(JSON.parse(out['order:f1']), ['XRPUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'])
})

test('a symbol removed on one side and untouched on the other is gone, and stays gone', () => {
  const base = pcU()
  const phone = pcU({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT'], collapsed: false }] })
  const out = mergeUnits(base, base, phone, {}, { 'order:f1': 5, 'entry:f1:ETHUSDT': 5 }, 0)
  assert.equal(out['entry:f1:ETHUSDT'], undefined)
  assert.deepEqual(JSON.parse(out['order:f1']), ['BTCUSDT'])
})

test('pins: one made on each side are both kept; one unpinned on one side is gone', () => {
  const folders = [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'], collapsed: false }]
  const base = pcU({ folders, pinned: ['BTCUSDT'] })
  const pc = pcU({ folders, pinned: ['BTCUSDT', 'ETHUSDT'] })
  const phone = pcU({ folders, pinned: ['SOLUSDT'] })
  const out = mergeUnits(base, pc, phone, { 'order:pins': 5, 'pin:ETHUSDT': 5 }, { 'order:pins': 6, 'pin:BTCUSDT': 6, 'pin:SOLUSDT': 6 }, 0)
  assert.deepEqual(sliceOf(out, slice()).pinned, ['SOLUSDT', 'ETHUSDT'])
})

test('pins after the update: a base without any pin units keeps the pin made on one side', () => {
  const { 'order:pins': _, ...base } = pcU()
  const pc = pcU()
  const phone = pcU({ pinned: ['ETHUSDT'] })
  const out = mergeUnits(base, pc, phone, { 'order:pins': 5 }, { 'order:pins': 9, 'pin:ETHUSDT': 9 }, 0)
  assert.deepEqual(sliceOf(out, slice()).pinned, ['ETHUSDT'])
  // Both stamped the list at their first start; the later, empty one must not drop the pin.
  const late = mergeUnits(base, pc, phone, { 'order:pins': 50 }, { 'order:pins': 9, 'pin:ETHUSDT': 9 }, 0)
  assert.deepEqual(sliceOf(late, slice()).pinned, ['ETHUSDT'])
})

test('a symbol removed on the PC while the phone pinned it: the pin goes with it', () => {
  const base = pcU()
  const pc = pcU({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT'], collapsed: false }] })
  const phone = pcU({ pinned: ['ETHUSDT'] })
  const out = mergeUnits(base, pc, phone, { 'order:f1': 5, 'entry:f1:ETHUSDT': 5 }, { 'order:pins': 6, 'pin:ETHUSDT': 6 }, 0)
  assert.equal(out['pin:ETHUSDT'], undefined)
  assert.deepEqual(sliceOf(out, slice()).pinned, [])
})

test('a request with pins passes the input check', () => {
  const units = unitsOf(slice({ pinned: ['BTCUSDT'] }))
  assert.ok(checkSyncRequest({ format: SYNC_FORMAT, units, stamps: {}, phoneNow: 1, baseId: null }))
})

test('first merge joins the pins of both sides', () => {
  const out = firstMerge(slice({ pinned: ['BTCUSDT'] }), slice({ pinned: ['ETHUSDT', 'BTCUSDT'] }), 'Tab vom Handy', ' (Handy)')
  assert.deepEqual(out.slice.pinned, ['BTCUSDT', 'ETHUSDT'])
})

test('phone deletes a folder the PC just added a symbol to → the folder comes back with it', () => {
  const two = { folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT'], collapsed: false }, { id: 'f2', name: 'Stocks', symbols: ['AAPL'], collapsed: false }] }
  const base = pcU(two)
  const pc = pcU({ folders: [two.folders[0], { ...two.folders[1], symbols: ['AAPL', 'NVDA'] }] })
  const phone = pcU({ folders: [two.folders[0]] })
  const out = mergeUnits(base, pc, phone, { 'order:f2': 9, 'entry:f2:NVDA': 9 }, { 'folder:f2': 8, 'order:folders': 8, 'order:f2': 8, 'entry:f2:AAPL': 8 }, 0)
  assert.ok(out['folder:f2'])
  assert.deepEqual(JSON.parse(out['order:folders']), ['f1', 'f2'])
  assert.ok(JSON.parse(out['order:f2']).includes('NVDA'))
})

test('first merge: folders meet by name, phone tabs with drawings become saved charts, names clash gets (Handy)', () => {
  const pc = slice({ charts: [{ id: 'c1', name: 'Idee', symbol: 'BTCUSDT', timeframe: '1h', drawings: [], indicators, savedAt: 1 }] })
  const phone = slice({
    folders: [{ id: 'x9', name: 'crypto ', symbols: ['SOLUSDT', 'BTCUSDT'], collapsed: false }],
    tabs: [{ id: 'p1', symbol: 'ETHUSDT', timeframe: '4h', range: null }],
    drawings: { 'p1:ETHUSDT': [{ id: 'q', type: 'hline', price: 3 }] },
    charts: [{ id: 'c2', name: 'idee', symbol: 'BTCUSDT', timeframe: '1D', drawings: [], indicators, savedAt: 2 }]
  })
  const { slice: out, savedTabs } = firstMerge(pc, phone, 'Tab vom Handy', ' (Handy)')
  assert.equal(out.folders.length, 1)
  assert.deepEqual(out.folders[0].symbols, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'])
  assert.deepEqual(out.tabs.map((t) => t.id), ['t1'])
  assert.equal(savedTabs, 1)
  const fromTab = out.charts.find((c) => c.name === 'Tab vom Handy')!
  assert.equal(fromTab.symbol, 'ETHUSDT')
  assert.equal(fromTab.drawings.length, 1)
  assert.ok(out.charts.some((c) => c.id === 'c2' && c.name === 'idee (Handy)'))
})

test('first merge: start folders in the other language are one folder, a folder with the same id keeps the phone symbols', () => {
  const pc = slice({
    folders: [
      { id: 'a', name: 'Krypto', symbols: ['BTCUSDT'], collapsed: false },
      { id: 'b', name: 'Aktien', symbols: ['AAPL'], collapsed: false },
      { id: 'c', name: 'Ideen', symbols: [], collapsed: false }
    ]
  })
  const phone = slice({
    folders: [
      { id: 'x', name: 'Crypto', symbols: ['BTCUSDT', 'SOLUSDT'], collapsed: false },
      { id: 'y', name: 'Stocks', symbols: ['NVDA'], collapsed: false },
      { id: 'c', name: 'Ideas', symbols: ['TSLA'], collapsed: false }
    ]
  })
  const out = firstMerge(pc, phone, 'Tab vom Handy', ' (Handy)').slice.folders
  assert.deepEqual(out.map((f) => [f.name, f.symbols]), [['Krypto', ['BTCUSDT', 'SOLUSDT']], ['Aktien', ['AAPL', 'NVDA']], ['Ideen', ['TSLA']]])
})

test('first merge: an exact name wins over a translated one', () => {
  const pc = slice({ folders: [{ id: 'a', name: 'Krypto', symbols: [], collapsed: false }, { id: 'b', name: 'Crypto', symbols: [], collapsed: false }] })
  const phone = slice({ folders: [{ id: 'x', name: 'Crypto', symbols: ['SOLUSDT'], collapsed: false }] })
  const out = firstMerge(pc, phone, 'Tab vom Handy', ' (Handy)').slice.folders
  assert.deepEqual(out.map((f) => f.symbols), [[], ['SOLUSDT']])
})

test('capTabs keeps the first three tabs and saves a dropped tab with drawings as a chart', () => {
  const tabs = ['a', 'b', 'c', 'd'].map((id) => ({ id, symbol: 'BTCUSDT', timeframe: '1h' as const, range: null }))
  const out = capTabs(slice({ tabs, drawings: { 'd:BTCUSDT': [{ id: 'z', type: 'hline', price: 1 }] } }), 3, 'Tab vom PC')
  assert.deepEqual(out.tabs.map((t) => t.id), ['a', 'b', 'c'])
  assert.equal(out.drawings['d:BTCUSDT'], undefined)
  assert.equal(out.charts.find((c) => c.name === 'Tab vom PC')?.drawings.length, 1)
})

// ── applyUnits: put the merge result onto the store as it is now (it may have changed meanwhile) ──

test('sliceOf rebuilds the slice from its units, keeping per-device bits', () => {
  const s = slice({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT', 'ETHUSDT'], collapsed: true }] })
  assert.deepEqual(sliceOf(unitsOf(s), s), s)
})

test('an alarm armed again on the other device starts its check at the new arm time here', () => {
  const here = slice({ alarms: [{ id: 'a1', symbol: 'BTCUSDT', op: 'above', price: 120, createdAt: 1, checkedUntil: 50, triggeredAt: 50, triggeredPrice: 120 }] })
  const there = slice({ alarms: [{ id: 'a1', symbol: 'BTCUSDT', op: 'above', price: 120, createdAt: 80, checkedUntil: 80 }] })
  assert.equal(sliceOf(unitsOf(there), here).alarms[0].checkedUntil, 80)
  // Without a new arm time the own, later check point stays.
  assert.equal(sliceOf(unitsOf(slice()), slice({ alarms: [{ ...slice().alarms[0], checkedUntil: 70 }] })).alarms[0].checkedUntil, 70)
})

test('a drawing made while the sync was underway survives the sync result', () => {
  const sent = slice()
  const sentUnits = unitsOf(sent)
  const remote = unitsOf(slice({ drawings: { 't1:BTCUSDT': [...sent.drawings['t1:BTCUSDT'], { id: 'B', type: 'hline', price: 7 }] } }))
  const now = slice({ drawings: { 't1:BTCUSDT': [...sent.drawings['t1:BTCUSDT'], { id: 'C', type: 'hline', price: 8 }] } })
  const ids = applyUnits(now, sentUnits, remote).drawings['t1:BTCUSDT'].map((d) => d.id)
  assert.deepEqual(ids.sort(), ['B', 'C', 'd1', 'd2'])
})

test('a folder deleted on the other side goes, with its symbols', () => {
  const two = slice({ folders: [{ id: 'f1', name: 'Crypto', symbols: ['BTCUSDT'], collapsed: false }, { id: 'f2', name: 'Stocks', symbols: ['AAPL'], collapsed: false }] })
  const out = applyUnits(two, unitsOf(two), unitsOf(slice({ folders: [two.folders[0]] })))
  assert.deepEqual(out.folders.map((f) => f.id), ['f1'])
})

test('broken units from the other side are skipped, not crashing', () => {
  const s = slice()
  const bad = { ...unitsOf(s), 'chart:x': '{oops', 'tab:t9': '{"symbol":5}', 'order:tabs': '["t1","t9"]', 'drawing:t1:BTCUSDT:z': 'null' }
  const out = sliceOf(bad, s)
  assert.deepEqual(out.tabs.map((t) => t.id), ['t1'])
  assert.equal(out.charts.length, 0)
  assert.equal(out.drawings['t1:BTCUSDT'].length, 2)
})

test('drawings, tabs and charts missing what they are drawn with are skipped', () => {
  const s = slice()
  const d = (key: string, v: unknown) => ({ [`drawing:t1:BTCUSDT:${key}`]: JSON.stringify(v) })
  const bad = {
    ...unitsOf(s),
    ...d('a', { id: 'a', type: 'trend', p1: { time: 1, price: 2 } }),
    ...d('b', { id: 'b', type: 'elliott', points: [{ time: 1, price: 2 }] }),
    ...d('c', { id: 'c', type: 'hline', price: 'x' }),
    ...d('e', { id: 'e', type: 'evil', price: 1 }),
    ...d('f', { id: 'f', type: 'text', points: [{ time: 1, price: 2 }] }),
    ...d('g', { id: 'g', type: 'rect', points: [{ time: 1, price: 2 }, { time: 3, price: 4 }], color: 7 }),
    ...d('ok', { id: 'ok', type: 'text', points: [{ time: 1, price: 2 }], text: 'hi' }),
    'tab:t9': JSON.stringify({ symbol: 'ETHUSDT', timeframe: '7x', range: null }),
    'order:tabs': '["t1","t9"]',
    'chart:c1': JSON.stringify({ id: 'c1', name: 'n', symbol: 'BTCUSDT', timeframe: '1h', drawings: [{ id: 'x', type: 'vline' }] })
  }
  const out = sliceOf(bad, s)
  assert.deepEqual(out.drawings['t1:BTCUSDT'].map((x) => x.id).sort(), ['d1', 'd2', 'ok'])
  assert.deepEqual(out.tabs.map((t) => t.id), ['t1'])
  assert.equal(out.charts.length, 0)
})

// ── one full round: phone sends, PC answers, phone receives ──

const labels = { fromPhone: 'Tab vom Handy', clash: ' (Handy)' }

test('checkSyncRequest refuses malformed or oversized input', () => {
  const ok = { units: { 'name:BTCUSDT': '"B"', indicators: '{}' }, stamps: { 'name:BTCUSDT': 5 }, phoneNow: 1, baseId: null }
  assert.ok(checkSyncRequest(ok))
  assert.equal(checkSyncRequest({ ...ok, units: { 'evil:../x': '1' } }), null)
  assert.equal(checkSyncRequest({ ...ok, units: { 'name:A': 5 } }), null)
  assert.equal(checkSyncRequest({ ...ok, stamps: { a: 'x' } }), null)
  assert.equal(checkSyncRequest({ ...ok, phoneNow: 'now' }), null)
  assert.equal(checkSyncRequest({ ...ok, units: { 'name:A': 'x'.repeat(300_001) } }), null)
  assert.equal(checkSyncRequest(null), null)
})

test('a full round: both sides end with the same data, and the next round changes nothing', () => {
  let pc = slice({ names: { BTCUSDT: 'Bitcoin' } })
  let phone = slice({ folders: [{ id: 'x', name: 'Crypto', symbols: ['SOLUSDT'], collapsed: false }], tabs: [{ id: 'p', symbol: 'ETHUSDT', timeframe: '1h', range: null }], drawings: {} })
  let pcSync = emptySync(), phoneSync = emptySync()
  for (let round = 0; round < 2; round++) {
    const sent = unitsOf(phone)
    const req = { format: SYNC_FORMAT, units: sent, stamps: phoneSync.stamps, phoneNow: 1000 + round, baseId: phoneSync.bases.pc?.[0]?.id ?? null }
    const a = answerSync(pc, pcSync, 'dev', req, 1000 + round, labels)
    pc = a.slice
    pcSync = a.sync
    const r = receiveSync(phone, phoneSync, 'pc', sent, a.reply, 1000 + round)
    phone = r.slice
    phoneSync = r.sync
    assert.deepEqual(unitsOf(phone), unitsOf(pc), 'round ' + round)
  }
  assert.deepEqual(pc.folders[0].symbols, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'])
  assert.deepEqual(phone.tabs.map((t) => t.id), ['t1'])
})

test('stamps of deleted units are dropped after a sync on both sides', () => {
  let pc = slice({ names: { BTCUSDT: 'Bitcoin', ETHUSDT: 'Ether' } })
  let phone = slice()
  let pcSync = emptySync(), phoneSync = emptySync()
  const round = (now: number) => {
    const sent = unitsOf(phone)
    const a = answerSync(pc, pcSync, 'dev', { format: SYNC_FORMAT, units: sent, stamps: phoneSync.stamps, phoneNow: now, baseId: phoneSync.bases.pc?.[0]?.id ?? null }, now, labels)
    pc = a.slice
    pcSync = a.sync
    const r = receiveSync(phone, phoneSync, 'pc', sent, a.reply, now)
    phone = r.slice
    phoneSync = r.sync
    return a.reply
  }
  round(10)
  assert.ok('name:ETHUSDT' in phoneSync.stamps)
  // The phone removes the name; the stamp of the deleted unit must not live on.
  phone = { ...phone, names: { BTCUSDT: 'Bitcoin' } }
  phoneSync = { ...phoneSync, stamps: stampChanges(phoneSync.seen, unitsOf(phone), phoneSync.stamps, 20), seen: unitsOf(phone) }
  const reply = round(20)
  assert.equal(pc.names.ETHUSDT, undefined)
  for (const st of [pcSync.stamps, phoneSync.stamps, reply.stamps]) {
    assert.equal('name:ETHUSDT' in st, false)
    assert.ok('name:BTCUSDT' in st)
  }
})

test('a change on the phone during the round stays and goes with the next round', () => {
  let pc = slice()
  let phone = slice()
  let pcSync = emptySync(), phoneSync = emptySync()
  const sent = unitsOf(phone)
  const a = answerSync(pc, pcSync, 'dev', { format: SYNC_FORMAT, units: sent, stamps: {}, phoneNow: 10, baseId: null }, 10, labels)
  pc = a.slice
  pcSync = a.sync
  // Meanwhile the phone renamed BTC.
  phone = { ...phone, names: { BTCUSDT: 'Neu' } }
  const r = receiveSync(phone, phoneSync, 'pc', sent, a.reply, 11)
  phone = r.slice
  phoneSync = r.sync
  assert.equal(phone.names.BTCUSDT, 'Neu')
  const b = answerSync(pc, pcSync, 'dev', { format: SYNC_FORMAT, units: unitsOf(phone), stamps: phoneSync.stamps, phoneNow: 20, baseId: phoneSync.bases.pc[0].id }, 20, labels)
  assert.equal(b.slice.names.BTCUSDT, 'Neu')
})

test('a lost reply does not delete what the PC added meanwhile (retry merges against the base the phone holds)', () => {
  let pc = slice()
  let phone = slice()
  let pcSync = emptySync(), phoneSync = emptySync()
  const roundTrip = (lose: boolean, now: number) => {
    const sent = unitsOf(phone)
    const a = answerSync(pc, pcSync, 'dev', { format: SYNC_FORMAT, units: sent, stamps: phoneSync.stamps, phoneNow: now, baseId: phoneSync.bases.pc?.[0]?.id ?? null }, now, labels)
    pc = a.slice
    pcSync = a.sync
    if (lose) return
    const r = receiveSync(phone, phoneSync, 'pc', sent, a.reply, now)
    phone = r.slice
    phoneSync = r.sync
  }
  roundTrip(false, 10)
  // The PC draws D; the next reply never reaches the phone.
  pc = { ...pc, drawings: { 't1:BTCUSDT': [...pc.drawings['t1:BTCUSDT'], { id: 'D', type: 'hline', price: 5 }] } }
  roundTrip(true, 20)
  roundTrip(false, 30)
  assert.ok(pc.drawings['t1:BTCUSDT'].some((d) => d.id === 'D'), 'PC keeps D')
  assert.ok(phone.drawings['t1:BTCUSDT'].some((d) => d.id === 'D'), 'phone gets D')
})

test('a first sync retried after a lost reply does not save the phone tabs twice', () => {
  let pc = slice()
  const phone = slice({ tabs: [{ id: 'p1', symbol: 'ETHUSDT', timeframe: '1h', range: null }], drawings: { 'p1:ETHUSDT': [{ id: 'q', type: 'hline', price: 1 }] } })
  let pcSync = emptySync()
  for (const now of [10, 20]) {
    const a = answerSync(pc, pcSync, 'dev', { format: SYNC_FORMAT, units: unitsOf(phone), stamps: {}, phoneNow: now, baseId: null }, now, labels)
    pc = a.slice
    pcSync = a.sync
  }
  assert.equal(pc.charts.filter((c) => c.name === 'Tab vom Handy').length, 1)
})

test('sliceOf keeps this device whole against odd units from another version', () => {
  const keep = slice({ indicators: { sma: { on: false, period: 20 }, atr: { on: false, period: 14 } } as unknown as SyncSlice['indicators'] })
  const u = unitsOf(slice())
  // An older phone without ATR, a fractional period, a range preset this version lacks, an id list that is no list.
  u.indicators = JSON.stringify({ sma: { on: true, period: 14.6 } })
  u['tab:t1'] = JSON.stringify({ symbol: 'BTCUSDT', timeframe: '1h', range: '10J' })
  u['order:f1'] = '{}'
  u['alarm:a2'] = JSON.stringify({ id: 'a2', symbol: 'BTCUSDT', price: 1 }) // no op, no createdAt
  const out = sliceOf(u, keep)
  assert.deepEqual(out.indicators, { sma: { on: true, period: 15 }, atr: { on: false, period: 14 } })
  assert.equal(out.tabs[0].range, null)
  assert.deepEqual(out.folders[0].symbols, [])
  assert.deepEqual(out.alarms.map((a) => a.id), ['a1'])
})

test('different sync formats are refused on both sides, before anything is merged or deleted', () => {
  const pc = slice()
  const sent = unitsOf(slice({ drawings: {} }))
  const req = checkSyncRequest({ format: SYNC_FORMAT + 1, units: sent, stamps: {}, phoneNow: 1, baseId: null })!
  assert.throws(() => answerSync(pc, emptySync(), 'dev', req, 1, labels), /sync-format/)
  // A request or reply without the field is from a build before it: format 1.
  assert.equal(checkSyncRequest({ units: sent, stamps: {}, phoneNow: 1, baseId: null })?.format, 1)
  const reply = { format: SYNC_FORMAT + 1, units: {}, stamps: {}, pcNow: 1, baseId: 'b' }
  assert.throws(() => receiveSync(slice(), emptySync(), 'pc', sent, reply, 1), /sync-format/)
})

test('cleanIndicators keeps the Keltner factor as a decimal and adds new indicators switched off', () => {
  const out = cleanIndicators(DEFAULT_INDICATORS, { squeeze: { on: true, kcMult: 1.5, period: 20.4 } })
  assert.equal(out.squeeze.on, true)
  assert.equal(out.squeeze.kcMult, 1.5)
  assert.equal(out.squeeze.period, 20)
  const old = cleanIndicators(DEFAULT_INDICATORS, { sma: { on: true, period: 20 } })
  assert.deepEqual([old.squeeze.on, old.adx.on, old.vp.on], [false, false, false])
  assert.equal(old.vp.rows, 30)
})

test('format 4: a line alarm with a broken line is dropped on the way in', () => {
  const s = slice()
  const units = unitsOf(s)
  units['alarm:bad'] = JSON.stringify({ id: 'bad', symbol: 'AAPL', op: 'above', price: 1, createdAt: 1, line: { key: 5 } })
  assert.equal(sliceOf(units, s).alarms.some((a) => a.id === 'bad'), false)
  assert.equal(SYNC_FORMAT, 4)
})

test('format 4: a line alarm survives the trip with its line', () => {
  const s = slice()
  const line = { key: 't1:AAPL', drawing: 'd1', part: 'top' }
  const a = { id: 'la', symbol: 'AAPL', op: 'below' as const, price: 210, createdAt: 100, line }
  const back = sliceOf(unitsOf({ ...s, alarms: [...s.alarms, a] }), s).alarms.find((x) => x.id === 'la')
  assert.deepEqual(back, a)
})

test('indicators from a device without patterns keep the local switch', () => {
  const local = { ...DEFAULT_INDICATORS, patterns: { on: true } }
  assert.equal(cleanIndicators(local, { sma: { on: false, period: 20 } }).patterns.on, true)
})

test('a box decided differently on both devices: after the trip the earlier side has won', () => {
  const line = (part: string) => ({ key: 't1:BTCUSDT', drawing: 'bx', part })
  const box = { entry: 100, wait: false }
  const s = slice({
    drawings: {
      't1:BTCUSDT': [
        { id: 'bx', type: 'long', points: [{ time: 1, price: 100 }, { time: 1, price: 110 }, { time: 1, price: 95 }, { time: 9, price: 100 }] }
      ]
    },
    alarms: [
      // Each unit came from another device: target off because the stop hit at 100, stop off because the target hit at 200.
      { id: 'bt', symbol: 'BTCUSDT', op: 'above', price: 110, createdAt: 1, line: line('target'), box, cancelledAt: 100 },
      { id: 'bs', symbol: 'BTCUSDT', op: 'below', price: 95, createdAt: 1, line: line('stop'), box, cancelledAt: 200 }
    ]
  })
  const out = sliceOf(unitsOf(s), s)
  assert.equal(out.drawings['t1:BTCUSDT'][0].type, 'long')
  assert.equal(out.alarms.find((a) => a.id === 'bs')?.triggeredAt, 100)
  assert.equal(out.alarms.find((a) => a.id === 'bt')?.cancelledAt, 100)
})

test('a box decided on both devices merges to the earlier hit, whichever device wrote last', () => {
  const line = (part: string) => ({ key: 't1:BTCUSDT', drawing: 'bx', part })
  const box = { entry: 100, wait: false }
  const pts = [{ time: 1, price: 100 }, { time: 1, price: 110 }, { time: 1, price: 95 }, { time: 9, price: 100 }]
  const drawings = { 't1:BTCUSDT': [{ id: 'bx', type: 'long' as const, points: pts }] }
  const target = { id: 'bt', symbol: 'BTCUSDT', op: 'above' as const, price: 110, createdAt: 1, line: line('target'), box }
  const stop = { id: 'bs', symbol: 'BTCUSDT', op: 'below' as const, price: 95, createdAt: 1, line: line('stop'), box }
  const base = slice({ drawings, alarms: [target, stop] })
  // Phone: the stop at 100. PC: the target at 200 (and the entry seen at 50).
  const phone = slice({ drawings, alarms: [{ ...target, cancelledAt: 100 }, { ...stop, triggeredAt: 100, triggeredPrice: 95 }] })
  const pc = slice({
    drawings,
    alarms: [
      { ...target, triggeredAt: 200, triggeredPrice: 110, box: { ...box, entryAt: 50 } },
      { ...stop, cancelledAt: 200, box: { ...box, entryAt: 50 } }
    ]
  })
  for (const [early, late] of [[1, 2], [2, 1]]) {
    const stampsPhone = { 'alarm:bt': early, 'alarm:bs': early }
    const stampsPc = { 'alarm:bt': late, 'alarm:bs': late }
    const merged = mergeUnits(unitsOf(base), unitsOf(pc), unitsOf(phone), stampsPc, stampsPhone, 0)
    const out = sliceOf(merged, pc).alarms
    const s = out.find((a) => a.id === 'bs')!
    const t = out.find((a) => a.id === 'bt')!
    assert.equal(s.triggeredAt, 100, `stamps ${early}/${late}`)
    assert.equal(s.cancelledAt, undefined)
    assert.equal(t.triggeredAt, undefined)
    assert.equal(t.cancelledAt, 100)
    assert.equal(s.box?.entryAt, 50)
  }
})

test('a box moved on the PC (armed again) beats an entry the phone noted on the old round, whatever the stamps', () => {
  const line = { key: 't1:BTCUSDT', drawing: 'bx', part: 'target' }
  const pts = [{ time: 1, price: 100 }, { time: 1, price: 112 }, { time: 1, price: 95 }, { time: 9, price: 100 }]
  const drawings = { 't1:BTCUSDT': [{ id: 'bx', type: 'long' as const, points: pts }] }
  const old = { id: 'bt', symbol: 'BTCUSDT', op: 'above' as const, price: 110, createdAt: 10, line, box: { entry: 100, wait: false } }
  const base = slice({ drawings, alarms: [old] })
  const pc = slice({ drawings, alarms: [{ ...old, price: 112, createdAt: 100 }] })
  const phone = slice({ drawings, alarms: [{ ...old, box: { ...old.box, entryAt: 55 } }] })
  const merged = mergeUnits(unitsOf(base), unitsOf(pc), unitsOf(phone), { 'alarm:bt': 100 }, { 'alarm:bt': 200 }, 0)
  const a = sliceOf(merged, pc).alarms.find((x) => x.id === 'bt')!
  assert.equal(a.price, 112)
  assert.equal(a.createdAt, 100)
})

test('a line alarm whose drawing is gone after the merge goes too (PC deleted the box, phone noted its entry)', () => {
  const line = { key: 't1:BTCUSDT', drawing: 'bx', part: 'target' }
  const pts = [{ time: 1, price: 100 }, { time: 1, price: 110 }, { time: 1, price: 95 }, { time: 9, price: 100 }]
  const withBox = { 't1:BTCUSDT': [{ id: 'bx', type: 'long' as const, points: pts }] }
  const a = { id: 'bt', symbol: 'BTCUSDT', op: 'above' as const, price: 110, createdAt: 10, line, box: { entry: 100, wait: false } }
  const base = slice({ drawings: withBox, alarms: [a] })
  const pc = slice({ drawings: { 't1:BTCUSDT': [] }, alarms: [] })
  const phone = slice({ drawings: withBox, alarms: [{ ...a, box: { ...a.box, entryAt: 55 } }] })
  const merged = mergeUnits(unitsOf(base), unitsOf(pc), unitsOf(phone), {}, { 'alarm:bt': 200 }, 0)
  assert.equal(merged['alarm:bt'], undefined)
})

test('capTabs takes the line alarms of a closed tab with it', () => {
  const tabs = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, symbol: 'ETHUSDT', timeframe: '1h' as const, range: null }))
  const s = slice({
    tabs,
    drawings: { 't4:ETHUSDT': [{ id: 'h', type: 'hline', price: 100 }] },
    alarms: [{ id: 'la', symbol: 'ETHUSDT', op: 'above', price: 100, createdAt: 1, line: { key: 't4:ETHUSDT', drawing: 'h', part: 'main' } }]
  })
  const out = applyUnits(s, unitsOf(s), unitsOf(capTabs(s, 3, 'x')))
  assert.equal(out.alarms.some((a) => a.id === 'la'), false)
})

test('a refused sync says which side is older: the PC names its format, a PC that does not is 1.0.0 or before', () => {
  const sent = unitsOf(slice({ drawings: {} }))
  const older = checkSyncRequest({ format: SYNC_FORMAT - 1, units: sent, stamps: {}, phoneNow: 1, baseId: null })!
  const newer = checkSyncRequest({ format: SYNC_FORMAT + 1, units: sent, stamps: {}, phoneNow: 1, baseId: null })!
  const refusal = (fn: () => unknown) => {
    try {
      fn()
    } catch (e) {
      return (e as Error).message
    }
    assert.fail('not refused')
  }
  // This PC refusing an older or a newer phone (the phone compares with its own format).
  assert.equal(staleSide(refusal(() => answerSync(slice(), emptySync(), 'dev', older, 1, labels)), older.format), 'phone')
  assert.equal(staleSide(refusal(() => answerSync(slice(), emptySync(), 'dev', newer, 1, labels)), newer.format), 'pc')
  // A PC too old to check answers with its own format; this phone refuses it.
  const old = { format: SYNC_FORMAT - 1, units: {}, stamps: {}, pcNow: 1, baseId: 'b' }
  assert.equal(staleSide(refusal(() => receiveSync(slice(), emptySync(), 'pc', sent, old, 1))), 'pc')
  // PCs up to 1.0.0 refuse without a number, and one older still with 'bad-request'.
  assert.equal(staleSide('sync-format'), 'pc')
  assert.equal(staleSide('bad-request'), 'pc')
  assert.equal(staleSide('store-stopped'), null)
})
