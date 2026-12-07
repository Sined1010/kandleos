import test from 'node:test'
import assert from 'node:assert/strict'
import { tipLeft, tipLeftOf, tipTop } from './tipPlace.ts'

test('tipLeft keeps a hint under its button while it fits', () => {
  assert.equal(tipLeft(100, 200, 1430), 100)
})

test('tipLeft pushes a hint at the right edge back into the window', () => {
  assert.equal(tipLeft(1350, 260, 1430), 1162)
})

test('tipLeft keeps the margin on the left, also for a hint wider than the window', () => {
  assert.equal(tipLeft(-20, 100, 1430), 8)
  assert.equal(tipLeft(50, 2000, 1430), 8)
})

test('tipLeftOf puts a hint left of the pane with a gap', () => {
  assert.equal(tipLeftOf(1174, 220), 948)
})

test('tipLeftOf keeps the margin when the hint is wider than the room', () => {
  assert.equal(tipLeftOf(100, 220), 8)
})

test('tipTop stays at the element while it fits', () => {
  assert.equal(tipTop(300, 80, 832), 300)
})

test('tipTop pushes a hint at the bottom back into the window', () => {
  assert.equal(tipTop(800, 80, 832), 744)
})

test('tipTop keeps the margin at the top', () => {
  assert.equal(tipTop(-20, 80, 832), 8)
})
