import test from 'node:test'
import assert from 'node:assert/strict'
import { tipBeside, tipLeft, tipTop, tipUnder } from './tipPlace.ts'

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

test('tipUnder puts a hint below its element with a gap', () => {
  assert.equal(tipUnder(100, 130, 40, 832), 136)
})

test('tipUnder puts a hint above its element when there is no room below (replay bar)', () => {
  assert.equal(tipUnder(790, 820, 40, 832), 744)
})

test('tipUnder keeps the margin at the top when neither side has room', () => {
  assert.equal(tipUnder(20, 800, 100, 832), 8)
})

test('tipBeside puts a hint left of the pane with a gap (watchlist)', () => {
  assert.equal(tipBeside(1174, 1430, 220, 1430), 948)
})

test('tipBeside puts a hint right of the pane when the left has no room (menu at the left edge)', () => {
  assert.equal(tipBeside(50, 250, 220, 1430), 256)
})

test('tipBeside keeps the margin when neither side has room', () => {
  assert.equal(tipBeside(100, 1300, 220, 1430), 8)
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
