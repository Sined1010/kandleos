import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDecimal, parsePlainDecimal } from './format.ts'

test('parseDecimal grouped reads thousands separators', () => {
  for (const [s, n] of [['10.000', 10000], ['10,000', 10000], ['10 000', 10000], ['1.000', 1000], ['2500', 2500], ['2500,50', 2500.5]] as const)
    assert.equal(parseDecimal(s, true), n, s)
})

test('parseDecimal not grouped rejects thousands look-alikes', () => {
  assert.equal(parseDecimal('1.000', false), null)
  assert.equal(parseDecimal('1,500', false), null)
  assert.equal(parseDecimal('1,5', false), 1.5)
  assert.equal(parseDecimal('0.25', false), 0.25)
  assert.equal(parseDecimal('0', false), 0)
})

test('parseDecimal rejects junk', () => {
  for (const g of [true, false]) for (const s of ['abc', '-1', '1,2,3', '', '1e3']) assert.equal(parseDecimal(s, g), null, s)
})

test('parsePlainDecimal reads decimals, never thousands', () => {
  for (const [s, n] of [['0,857', 0.857], ['1.134', 1.134], [',5', 0.5], ['0.905', 0.905], ['2', 2], ['0', 0]] as const) assert.equal(parsePlainDecimal(s), n, s)
  for (const s of ['1,2,3', 'abc', '', '-1', '1e5']) assert.equal(parsePlainDecimal(s), null, s)
})
