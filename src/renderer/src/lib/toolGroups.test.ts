import test from 'node:test'
import assert from 'node:assert/strict'
import { BAR, barMode, cleanLast, GROUPS, groupOf, hintDetail, nearAny, remember, shownTool } from './toolGroups.ts'
import { CLICKS } from '../../../shared/drawings.ts'
import type { Tool } from '../store/useStore.ts'

// Every tool, complete by type (CLICKS has one entry per tool but the cursor): a new tool missing from the bar fails here.
const ALL = ['cursor', ...Object.keys(CLICKS)] as Tool[]
const SINGLE: Tool[] = ['cursor', 'rect', 'avwap', 'text']

test('every tool except cursor, rect, avwap and text is in exactly one group', () => {
  for (const id of ALL) {
    const n = GROUPS.filter((g) => g.tools.includes(id)).length
    assert.equal(n, SINGLE.includes(id) ? 0 : 1, id)
    assert.equal(groupOf(id) === undefined, SINGLE.includes(id), id)
  }
})

test('BAR lists every tool exactly once, directly or through its group', () => {
  const listed = BAR.flatMap((s) => (s === '|' ? [] : 'tool' in s ? [s.tool] : GROUPS.find((g) => g.id === s.group)!.tools))
  assert.deepEqual([...listed].sort(), [...ALL].sort())
})

test('shownTool falls back to the first tool', () => {
  assert.equal(shownTool('fib', {}), 'fib')
  assert.equal(shownTool('waves', { waves: 'sine' }), 'sine')
  assert.equal(shownTool('fib', { fib: 'sine' }), 'fib')
  assert.equal(shownTool('lines', { lines: 'gone' as Tool }), 'trend')
})

test('hintDetail drops the name the hint already shows in bold', () => {
  assert.equal(hintDetail('Auswahl', 'Auswahl'), '')
  assert.equal(hintDetail('Trendlinie (2 Klicks)', 'Trendlinie'), '2 Klicks')
  assert.equal(hintDetail('Strahl – Trendlinie bis zum Rand verlängert (2 Klicks)', 'Strahl'), 'Trendlinie bis zum Rand verlängert (2 Klicks)')
  assert.equal(hintDetail('Messen – Preis, Prozent und Kerzen (2 Klicks)', 'Messen'), 'Preis, Prozent und Kerzen (2 Klicks)')
  // A hint that does not start with the name stays whole.
  assert.equal(hintDetail('Fibonacci Retracement (2 Klicks: Hoch → Tief)', 'Retracement'), 'Fibonacci Retracement (2 Klicks: Hoch → Tief)')
  // A longer word that merely starts like the name is no match.
  assert.equal(hintDetail('Textfeld (1 Klick)', 'Text'), 'Textfeld (1 Klick)')
})

test('cleanLast keeps a stored object and turns anything else into none, instead of refusing the whole file', () => {
  assert.deepEqual(cleanLast({ fib: 'fibfan' }), { fib: 'fibfan' })
  for (const bad of [null, [], 'fib', 5, undefined]) assert.deepEqual(cleanLast(bad), {}, String(bad))
})

test('remember keeps the last tool of its group only', () => {
  assert.deepEqual(remember({}, 'ray'), { lines: 'ray' })
  const l = { lines: 'ray' as Tool }
  assert.equal(remember(l, 'text'), l)
  assert.equal(remember(l, 'ray'), l)
  assert.deepEqual(remember(l, 'short'), { lines: 'ray', trade: 'short' })
})

test('barMode: names win over auto, both off is closed', () => {
  assert.equal(barMode(false, false), 'closed')
  assert.equal(barMode(false, true), 'auto')
  assert.equal(barMode(true, false), 'open')
  assert.equal(barMode(true, true), 'open')
})

test('nearAny: inside, within the pad, outside', () => {
  const r = { left: 10, top: 10, right: 30, bottom: 20 }
  assert.equal(nearAny({ x: 20, y: 15 }, [r], 0), true)
  assert.equal(nearAny({ x: 36, y: 15 }, [r], 8), true)
  assert.equal(nearAny({ x: 39, y: 15 }, [r], 8), false)
  assert.equal(nearAny({ x: 20, y: 15 }, [], 8), false)
  assert.equal(nearAny({ x: 0, y: 0 }, [{ left: 50, top: 50, right: 60, bottom: 60 }, r], 10), true)
})
