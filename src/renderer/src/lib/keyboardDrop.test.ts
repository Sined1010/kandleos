import assert from 'node:assert/strict'
import test from 'node:test'
import { keyboardDrop } from './keyboardDrop.ts'

test('keyboardDrop: with the keyboard open the bar moves down to 8 px above it', () => {
  // Viewport 914 → 584 with the keyboard; bar bottom at 400 without a drop yet.
  assert.equal(keyboardDrop(0, 400, 584, 914), 176)
  // Already dropped by 176: its bottom is at 576, so it stays.
  assert.equal(keyboardDrop(176, 576, 584, 914), 176)
})

test('keyboardDrop: no keyboard (viewport about full height), no drop', () => {
  assert.equal(keyboardDrop(176, 576, 914, 914), 0)
  assert.equal(keyboardDrop(0, 400, 850, 914), 0)
})

test('keyboardDrop: never moves the bar up', () => {
  assert.equal(keyboardDrop(0, 600, 584, 914), 0)
})
