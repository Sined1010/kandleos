import test from 'node:test'
import assert from 'node:assert/strict'
import { tipLeft } from './tipPlace.ts'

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
