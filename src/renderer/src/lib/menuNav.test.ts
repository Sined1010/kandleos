import test from 'node:test'
import assert from 'node:assert/strict'
import { menuKey, startIndex } from './menuNav.ts'

const F = [false, true, false, false] // entry 1 disabled

test('startIndex: chosen if free, else first free, else -1', () => {
  assert.equal(startIndex(F, 2), 2)
  assert.equal(startIndex(F, 1), 0)
  assert.equal(startIndex([true, false], -1), 1)
  assert.equal(startIndex([true, true], -1), -1)
})

test('first arrow after a mouse open only shows the focused entry', () => {
  assert.deepEqual(menuKey({ at: 0, kbd: false }, 'ArrowDown', F), { at: 0, kbd: true })
  assert.deepEqual(menuKey({ at: 0, kbd: false }, 'ArrowUp', F), { at: 0, kbd: true })
})

test('arrows wrap and skip disabled entries', () => {
  assert.deepEqual(menuKey({ at: 0, kbd: true }, 'ArrowDown', F), { at: 2, kbd: true })
  assert.deepEqual(menuKey({ at: 3, kbd: true }, 'ArrowDown', F), { at: 0, kbd: true })
  assert.deepEqual(menuKey({ at: 0, kbd: true }, 'ArrowUp', F), { at: 3, kbd: true })
  assert.deepEqual(menuKey({ at: 2, kbd: true }, 'ArrowUp', F), { at: 0, kbd: true })
})

test('from no focus, arrows go to the first or the last free entry', () => {
  assert.deepEqual(menuKey({ at: -1, kbd: true }, 'ArrowUp', [false, false, false]), { at: 2, kbd: true })
  assert.deepEqual(menuKey({ at: -1, kbd: true }, 'ArrowDown', [true, false, false]), { at: 1, kbd: true })
})

test('Home and End jump to the first and last free entry, also from a mouse open', () => {
  assert.deepEqual(menuKey({ at: 2, kbd: false }, 'Home', [true, false, false]), { at: 1, kbd: true })
  assert.deepEqual(menuKey({ at: 0, kbd: true }, 'End', [false, false, true]), { at: 1, kbd: true })
})

test('no free entry: arrows do nothing harmful; other keys are not ours', () => {
  assert.deepEqual(menuKey({ at: -1, kbd: false }, 'ArrowDown', [true, true]), { at: -1, kbd: true })
  assert.deepEqual(menuKey({ at: -1, kbd: true }, 'ArrowDown', [true, true]), { at: -1, kbd: true })
  assert.equal(menuKey({ at: 0, kbd: true }, 'Enter', F), null)
  assert.equal(menuKey({ at: 0, kbd: true }, 'a', F), null)
})
