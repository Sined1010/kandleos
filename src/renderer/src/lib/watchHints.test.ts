import test from 'node:test'
import assert from 'node:assert/strict'
import { setLang } from '../../../shared/i18n.ts'
import { folderHint, rowHint } from './watchHints.ts'

setLang('de')

test('rowHint with a display name', () => {
  assert.deepEqual(rowHint('Apple Inc.', 'AAPL', 'own'), {
    name: 'Apple Inc. · AAPL',
    detail: 'Ziehen: sortieren oder in anderen Ordner\nDoppelklick: umbenennen\nRechtsklick oder ⋯: alle Aktionen'
  })
})

test('rowHint without a display name shows the symbol once', () => {
  assert.equal(rowHint(undefined, 'AAPL', 'own').name, 'AAPL')
})

test('rowHint in a sorted list only moves', () => {
  assert.equal(rowHint(undefined, 'AAPL', 'sorted').detail.split('\n')[0], 'Ziehen: in anderen Ordner')
})

test('rowHint for a pinned value', () => {
  assert.equal(rowHint('Bitcoin', 'BTCUSDT', 'pinned').detail, 'Rechtsklick oder ⋯: alle Aktionen')
})

test('folderHint in the list', () => {
  assert.deepEqual(folderHint('Langfristige Dividendenwerte Europa', 'list'), {
    name: 'Langfristige Dividendenwerte Europa',
    detail: 'Klick: auf- oder zuklappen\nDoppelklick: umbenennen\nRechtsklick oder ⋯: alle Aktionen'
  })
})

test('folderHint on the open folder bar', () => {
  assert.equal(folderHint('Stocks', 'bar').detail, 'Rechtsklick oder ⋯: alle Aktionen')
})

test('folderHint on a folder tile', () => {
  assert.equal(folderHint('Stocks', 'tile').detail, 'Klick: öffnen\nRechtsklick oder ⋯: alle Aktionen')
})

test('rowHint in English', () => {
  setLang('en')
  assert.equal(
    rowHint('Apple Inc.', 'AAPL', 'own').detail,
    'Drag: sort or move to another folder\nDouble-click: rename\nRight-click or ⋯: all actions'
  )
  setLang('de')
})

test('rowHint with a display name equal to the symbol shows it once', () => {
  assert.equal(rowHint('SAP.DE', 'SAP.DE', 'own').name, 'SAP.DE')
})
