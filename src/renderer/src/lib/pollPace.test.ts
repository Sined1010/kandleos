import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pollGroups } from './pollPace.ts'

const symbols = (n: number, suffix = '') => Array.from({ length: n }, (_, i) => `S${i}${suffix}`)

test('Yahoo is asked about one value a second at most: a long list is polled more slowly, a short one as before', () => {
  assert.deepEqual(pollGroups(symbols(10), 15_000, 'yahoo', false), [{ list: symbols(10), ms: 15_000 }])
  assert.deepEqual(pollGroups(symbols(100), 15_000, 'yahoo', false), [{ list: symbols(100), ms: 100_000 }])
  // A slower pace asked for stays.
  assert.deepEqual(pollGroups(symbols(30), 60_000, 'yahoo', false), [{ list: symbols(30), ms: 60_000 }])
})

test('with Alpaca and the Yahoo extra, the values Alpaca lacks get their own slower group; Alpaca keeps its pace', () => {
  const us = ['AAPL', 'MSFT']
  const other = symbols(20, '.DE')
  assert.deepEqual(pollGroups([...us, ...other], 5_000, 'alpaca', true), [
    { list: us, ms: 5_000 },
    { list: other, ms: 20_000 }
  ])
  // Without the extra everything goes to Alpaca, as before.
  assert.deepEqual(pollGroups([...us, ...other], 5_000, 'alpaca', false), [{ list: [...us, ...other], ms: 5_000 }])
  assert.deepEqual(pollGroups([], 5_000, 'alpaca', true), [])
})
