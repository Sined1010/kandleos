import test from 'node:test'
import assert from 'node:assert/strict'
import { fitLevel } from './barFit.ts'

/** Measures from a list and records which levels were asked for. */
const from = (needs: number[]) => {
  const asked: number[] = []
  return { asked, measure: (level: number) => (asked.push(level), needs[level]) }
}

test('fitLevel takes the fullest level that fits', () => {
  assert.equal(fitLevel(from([1242, 1000, 790]).measure, 1430), 0)
  assert.equal(fitLevel(from([1450, 1180, 790]).measure, 1430), 1)
  assert.equal(fitLevel(from([1450, 1180, 790]).measure, 1180), 1)
  assert.equal(fitLevel(from([1450, 1180, 790]).measure, 1000), 2)
})

test('fitLevel stops measuring at the first level that fits (icons only are never shown for a fitting bar)', () => {
  const m = from([1242, 1000, 790])
  fitLevel(m.measure, 1430)
  assert.deepEqual(m.asked, [0])
})

test('fitLevel falls back to the last level when nothing fits, without measuring it', () => {
  const m = from([1450, 1180, 790])
  assert.equal(fitLevel(m.measure, 600), 2)
  assert.deepEqual(m.asked, [0, 1])
})
