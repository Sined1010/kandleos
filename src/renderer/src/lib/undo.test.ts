import test from 'node:test'
import assert from 'node:assert/strict'
import { applyStep, isTop, pushStep, recordStep, runStep, sameDrawing, settleAlarms, stepFits, UNDO_LIMIT, type Step } from './undo.ts'
import type { Alarm } from '../../../shared/alarms.ts'
import type { Drawing } from '../store/useStore.ts'

const h = (id: string, price: number, extra: Partial<Drawing> = {}): Drawing => ({ id, type: 'hline', price, ...extra }) as Drawing
const txt = (id: string, text: string): Drawing => ({ id, type: 'text', points: [{ time: 1, price: 1 }], text })
const al = (id: string, drawing: string, part = 'main'): Alarm => ({
  id,
  symbol: 'X',
  op: 'above',
  price: 1,
  createdAt: 0,
  line: { key: 'k', drawing, part, tf: '1h' }
})
const step = (changes: Step['changes'], alarms: Alarm[] = []): Step => ({ changes, alarms })

test('recordStep: an added line is one change from null', () => {
  const A = h('a', 1)
  assert.deepEqual(recordStep([], [A], []), step([{ id: 'a', before: null, after: A }]))
})

test('recordStep: unchanged objects record nothing', () => {
  const A = h('a', 1)
  assert.equal(recordStep([A], [A], []), null)
})

test('recordStep: clearing three lines keeps their order and the dropped alarms', () => {
  const [a, b, c] = [h('a', 1), h('b', 2), h('c', 3)]
  const w = [al('w1', 'b')]
  const s = recordStep([a, b, c], [], w)!
  assert.deepEqual(s.changes.map((x) => [x.id, x.after]), [['a', null], ['b', null], ['c', null]])
  assert.deepEqual(s.alarms, w)
})

test('recordStep: a new empty text is no step, its first text is one add', () => {
  assert.equal(recordStep([], [txt('t', '')], []), null)
  const s = recordStep([txt('t', '')], [txt('t', 'hi')], [])!
  assert.deepEqual(s.changes, [{ id: 't', before: null, after: txt('t', 'hi') }])
})

test('recordStep: discarding a new empty text is no step', () => {
  assert.equal(recordStep([txt('t', '')], [], []), null)
})

test('recordStep: the same colour clicked again is no step, a new alarm end is one', () => {
  const A = h('a', 1, { color: '#fff' })
  assert.equal(recordStep([A], [h('a', 1, { color: '#fff' })], []), null)
  assert.equal(recordStep([A], [h('a', 1, { color: '#fff', alarmUntil: 50 })], [])!.changes.length, 1)
})

test('pushStep: caps at 50 and clears redo', () => {
  let hist = { undo: [], redo: [step([{ id: 'r', before: null, after: null }])] } as ReturnType<typeof pushStep>
  for (let i = 0; i <= UNDO_LIMIT; i++) hist = pushStep(hist, step([{ id: String(i), before: null, after: h(String(i), i) }]))
  assert.equal(UNDO_LIMIT, 50)
  assert.equal(hist.undo.length, 50)
  assert.equal(hist.undo[0].changes[0].id, '1')
  assert.deepEqual(hist.redo, [])
})

test('sameDrawing: key order and alarmUntil do not matter', () => {
  const a = { id: 'a', type: 'hline', price: 1 } as Drawing
  const b = { price: 1, alarmUntil: 9, type: 'hline', id: 'a' } as Drawing
  assert.ok(sameDrawing(a, b))
  assert.ok(!sameDrawing(a, b, true))
  assert.ok(!sameDrawing(a, h('a', 2)))
  assert.ok(sameDrawing(null, null))
  assert.ok(!sameDrawing(null, a))
  assert.ok(sameDrawing(txt('t', 'x'), { text: 'x', points: [{ price: 1, time: 1 }], type: 'text', id: 't' }))
})

test('stepFits: a line moved elsewhere no longer fits', () => {
  const s = step([{ id: 'a', before: h('a', 1), after: h('a', 2) }])
  assert.ok(!stepFits([h('a', 3)], s, 'undo'))
  assert.ok(!stepFits([], s, 'undo'))
  assert.ok(stepFits([h('a', 2)], s, 'undo'))
  assert.ok(stepFits([h('a', 1)], s, 'redo'))
  const added = step([{ id: 'b', before: null, after: h('b', 1) }])
  assert.ok(stepFits([], added, 'redo'))
  assert.ok(!stepFits([h('b', 1)], added, 'redo'))
})

test('stepFits: an alarm end set by the step and changed elsewhere since no longer fits', () => {
  const s = step([{ id: 'a', before: h('a', 1), after: h('a', 1, { alarmUntil: 100 }) }])
  assert.ok(stepFits([h('a', 1, { alarmUntil: 100 })], s, 'undo'))
  // Arming drops an end that has passed (endsAhead): still the step's own end.
  assert.ok(stepFits([h('a', 1)], s, 'undo'))
  // The phone moved the end to 200: undo would overwrite it.
  assert.ok(!stepFits([h('a', 1, { alarmUntil: 200 })], s, 'undo'))
  assert.ok(!stepFits([h('a', 1, { alarmUntil: 200 })], s, 'redo'))
})

test('isTop: a note only undoes its own step', () => {
  const s1 = step([{ id: 'a', before: h('a', 1), after: null }])
  const s2 = step([{ id: 'b', before: null, after: h('b', 1) }])
  const h1 = pushStep(undefined, s1)
  assert.ok(isTop(h1, s1))
  assert.ok(!isTop(pushStep(h1, s2), s1))
  assert.ok(!isTop({ undo: [], redo: [s1] }, s1))
  assert.ok(!isTop(undefined, s1))
})

test('applyStep: undo of a delete appends it again, redo removes it', () => {
  const A = h('a', 1)
  const s = step([{ id: 'a', before: A, after: null }])
  const b = h('b', 2)
  const undone = applyStep([b], s, 'undo')
  assert.deepEqual(undone.list, [b, A])
  assert.deepEqual(undone.appeared, [A])
  assert.deepEqual(undone.vanished, [])
  const redone = applyStep(undone.list, s, 'redo')
  assert.deepEqual(redone.list, [b])
  assert.deepEqual(redone.vanished, ['a'])
})

test('applyStep: undo of a move replaces in place and reports the pair', () => {
  const [a1, a2, b, c] = [h('a', 1), h('a', 2), h('b', 5), h('c', 6)]
  const r = applyStep([b, a2, c], step([{ id: 'a', before: a1, after: a2 }]), 'undo')
  assert.deepEqual(r.list, [b, a1, c])
  assert.deepEqual(r.edited, [{ old: a2, now: a1 }])
})

test('applyStep: undo of a move keeps the current alarm end', () => {
  const r = applyStep([h('a', 2, { alarmUntil: 500 })], step([{ id: 'a', before: h('a', 1), after: h('a', 2) }]), 'undo')
  assert.deepEqual(r.list, [h('a', 1, { alarmUntil: 500 })])
})

test('applyStep: a step that set the alarm end puts the old one back', () => {
  const r = applyStep([h('a', 1, { alarmUntil: 500 })], step([{ id: 'a', before: h('a', 1), after: h('a', 1, { alarmUntil: 500 }) }]), 'undo')
  assert.deepEqual(r.list, [h('a', 1)])
})

test('runStep: a step changed elsewhere is dropped and the next undo takes the one before', () => {
  const [a, b] = [h('a', 1), h('b', 2)]
  const hist = pushStep(pushStep(undefined, step([{ id: 'a', before: null, after: a }])), step([{ id: 'b', before: null, after: b }]))
  // The phone moved b since: its add no longer fits.
  const s = { drawings: { k: [a, h('b', 9)] }, alarms: [], history: { k: hist } }
  const gone = runStep(s, 'k', 'undo', 0, (x) => x)
  assert.equal(gone.kind, 'gone')
  assert.equal(gone.history.k.undo.length, 1)
  assert.deepEqual(gone.history.k.redo, [])
  const next = runStep({ ...s, history: gone.history }, 'k', 'undo', 0, (x) => x)
  assert.equal(next.kind, 'done')
  assert.deepEqual(next.kind === 'done' && next.drawings.k, [h('b', 9)])
  assert.equal(runStep({ ...s, history: {} }, 'k', 'undo', 0, (x) => x).kind, 'empty')
})

test('runStep: a deleted line comes back without its passed end and with its alarm restarted', () => {
  const line = h('a', 1, { alarmUntil: 50 })
  const w1 = al('w1', 'a')
  const s = { drawings: { k: [] }, alarms: [], history: { k: pushStep(undefined, step([{ id: 'a', before: line, after: null }], [w1])) } }
  const r = runStep(s, 'k', 'undo', 100, (a, d) => ({ ...a, createdAt: 100, price: (d as { price: number }).price }))
  assert.equal(r.kind, 'done')
  if (r.kind !== 'done') return
  assert.deepEqual(r.drawings.k, [h('a', 1)])
  assert.deepEqual(r.alarms, [{ ...w1, createdAt: 100 }])
  assert.deepEqual(r.history.k.redo[0].alarms, [])
  assert.equal(r.selectedId, 'a')
})

test('runStep: an alarm the store turns off (no price) does not come back with its line', () => {
  const line = h('a', 1)
  const w1 = al('w1', 'a')
  const s = { drawings: { k: [] }, alarms: [], history: { k: pushStep(undefined, step([{ id: 'a', before: line, after: null }], [w1])) } }
  const r = runStep(s, 'k', 'undo', 100, () => null)
  assert.ok(r.kind === 'done')
  if (r.kind !== 'done') return
  assert.deepEqual(r.drawings.k, [line])
  assert.deepEqual(r.alarms, [])
  // It stays in the step: deleting again and undoing with a price brings it back.
  const again = runStep({ drawings: r.drawings, alarms: r.alarms, history: r.history }, 'k', 'redo', 100, (x) => x)
  assert.ok(again.kind === 'done')
  if (again.kind !== 'done') return
  const back = runStep({ drawings: again.drawings, alarms: again.alarms, history: again.history }, 'k', 'undo', 100, (x) => x)
  assert.ok(back.kind === 'done' && back.alarms.some((a) => a.id === 'w1'))
})

test('runStep: a line armed again meanwhile gets no second alarm from the step', () => {
  const line = h('a', 1)
  const w1 = al('w1', 'a')
  const s = { drawings: { k: [] }, alarms: [], history: { k: pushStep(undefined, step([{ id: 'a', before: line, after: null }], [w1])) } }
  const off = runStep(s, 'k', 'undo', 100, () => null)
  assert.ok(off.kind === 'done')
  if (off.kind !== 'done') return
  const w2 = al('w2', 'a')
  const del = runStep({ drawings: off.drawings, alarms: [w2], history: off.history }, 'k', 'redo', 100, (x) => x)
  assert.ok(del.kind === 'done')
  if (del.kind !== 'done') return
  const back = runStep({ drawings: del.drawings, alarms: del.alarms, history: del.history }, 'k', 'undo', 100, (x) => x)
  assert.ok(back.kind === 'done')
  assert.deepEqual(back.kind === 'done' && back.alarms.map((a) => a.id), ['w2'])
})

test('settleAlarms: undoing a move without a price turns the alarm off, redo brings it back', () => {
  const s = step([{ id: 'a', before: h('a', 1), after: h('a', 2) }])
  const w1 = al('w1', 'a')
  const off = settleAlarms([w1], 'k', s, applyStep([h('a', 2)], s, 'undo'), () => null)
  assert.deepEqual(off.alarms, [])
  assert.deepEqual(off.dropped, [w1])
  const on = settleAlarms(off.alarms, 'k', { ...s, alarms: off.dropped }, applyStep([h('a', 1)], { ...s, alarms: off.dropped }, 'redo'), (a) => a)
  assert.deepEqual(on.alarms, [w1])
})

test('runStep: undoing an add leaves nothing selected, redo selects it again', () => {
  const A = h('a', 1)
  const s = { drawings: { k: [A] }, alarms: [], history: { k: pushStep(undefined, step([{ id: 'a', before: null, after: A }])) } }
  const u = runStep(s, 'k', 'undo', 0, (x) => x)
  assert.ok(u.kind === 'done' && u.selectedId === null)
  if (u.kind !== 'done') return
  const r = runStep({ drawings: u.drawings, alarms: u.alarms, history: u.history }, 'k', 'redo', 0, (x) => x)
  assert.ok(r.kind === 'done' && r.selectedId === 'a')
})

test('settleAlarms: armed, undo, redo brings the alarm back', () => {
  const A = h('a', 1)
  const added = step([{ id: 'a', before: null, after: A }])
  const w1 = al('w1', 'a')
  const other = { ...al('o', 'x'), line: { key: 'other', drawing: 'a', part: 'main' } }
  const restarted: string[] = []
  const restart = (a: Alarm, d: Drawing) => (restarted.push(`${a.id}@${d.id}`), { ...a, createdAt: 9 })

  const undone = settleAlarms([w1, other], 'k', added, applyStep([A], added, 'undo'), restart)
  assert.deepEqual(undone.dropped, [w1])
  assert.deepEqual(undone.alarms, [other])

  const back = { ...added, alarms: undone.dropped }
  const redone = settleAlarms(undone.alarms, 'k', back, applyStep([], back, 'redo'), restart)
  assert.deepEqual(redone.alarms.map((a) => a.id), ['o', 'w1'])
  assert.equal(redone.alarms[1].createdAt, 9)
  assert.deepEqual(restarted, ['w1@a'])
})

test('settleAlarms: a deleted line gets its alarms back once', () => {
  const A = h('a', 1)
  const w1 = al('w1', 'a')
  const deleted = step([{ id: 'a', before: A, after: null }], [w1])
  const once = settleAlarms([], 'k', deleted, applyStep([], deleted, 'undo'), (a) => a)
  assert.deepEqual(once.alarms, [w1])
  const twice = settleAlarms([w1], 'k', deleted, applyStep([], deleted, 'undo'), (a) => a)
  assert.deepEqual(twice.alarms, [w1])
})

test('settleAlarms: a colour change does not restart alarms', () => {
  const s = step([{ id: 'a', before: h('a', 1, { color: '#f00' }), after: h('a', 1) }])
  let calls = 0
  const r = settleAlarms([al('w1', 'a')], 'k', s, applyStep([h('a', 1)], s, 'undo'), (a) => (calls++, a))
  assert.equal(calls, 0)
  assert.deepEqual(r.alarms, [al('w1', 'a')])
})

test('settleAlarms: undoing a move restarts the line alarms', () => {
  const s = step([{ id: 'a', before: h('a', 1), after: h('a', 2) }])
  const r = settleAlarms([al('w1', 'a')], 'k', s, applyStep([h('a', 2)], s, 'undo'), (a, d) => ({ ...a, price: (d as { price: number }).price }))
  assert.equal(r.alarms[0].price, 1)
})

test('settleAlarms: an alarm whose line part is gone is dropped and kept in the step', () => {
  // A ray drawn to the left has no line that can carry an alarm (lineParts).
  const right = { id: 'r', type: 'ray', points: [{ time: 1, price: 1 }, { time: 2, price: 2 }] } as Drawing
  const left = { id: 'r', type: 'ray', points: [{ time: 2, price: 1 }, { time: 1, price: 2 }] } as Drawing
  const s = step([{ id: 'r', before: left, after: right }])
  const w = al('w1', 'r')
  const r = settleAlarms([w], 'k', s, applyStep([right], s, 'undo'), (a) => a)
  assert.deepEqual(r.alarms, [])
  assert.deepEqual(r.dropped, [w])
  const back = settleAlarms(r.alarms, 'k', { ...s, alarms: r.dropped }, applyStep([left], { ...s, alarms: r.dropped }, 'redo'), (a) => a)
  assert.deepEqual(back.alarms, [w])
})
