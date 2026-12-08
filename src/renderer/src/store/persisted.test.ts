import test from 'node:test'
import assert from 'node:assert/strict'
import { PERSISTED, persistedOnly } from './persisted.ts'

test('only the saved fields come back from a file; memory-only state never does (audit run-2, 08.12.)', () => {
  // replay/history/journalOpen are session state: a backup carrying them drove bookings or broke every start.
  const p = persistedOnly({ symbol: 'AAPL', replay: null, history: null, journalOpen: true, replayPick: true, setSymbol: 1 })
  assert.deepEqual(p, { symbol: 'AAPL' })
  for (const k of ['replay', 'history', 'journalOpen', 'replayPick', 'finnhubKey']) assert.ok(!(PERSISTED as readonly string[]).includes(k), k)
  assert.deepEqual(persistedOnly(undefined), {})
})
