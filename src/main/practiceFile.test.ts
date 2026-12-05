import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPracticeFile } from './practiceFile.ts'
import type { PracticeLine } from '../shared/practice.ts'

const dir = () => mkdtemp(join(tmpdir(), 'practice-'))
const reset = (id: string): PracticeLine => ({ v: 1, at: 1, reset: { id, start: 10000, currency: 'EUR' } })
const exit = (id: string): PracticeLine => ({ v: 1, at: 2, exit: { id, time: 5, price: 100, qty: 1, fee: 0, reason: 'manual' } })

test('append then list in a new instance returns the same lines in order', async () => {
  const d = await dir()
  const lines = [reset('a'), exit('b'), exit('c')]
  await createPracticeFile(d).append(lines.slice(0, 1))
  await createPracticeFile(d).append(lines.slice(1))
  assert.deepEqual(await createPracticeFile(d).list(), lines)
})

test('a half-written last line is skipped and the next append starts on a new line', async () => {
  const d = await dir()
  await createPracticeFile(d).append([reset('a')])
  await appendFile(join(d, 'practice.jsonl'), '{"v":1,"at":3,"ex', 'utf8')
  const p = createPracticeFile(d)
  assert.deepEqual(await p.list(), [reset('a')])
  await p.append([exit('b')])
  assert.deepEqual(await createPracticeFile(d).list(), [reset('a'), exit('b')])
})

test('append rejects an invalid line and writes none of the batch', async () => {
  const d = await dir()
  const p = createPracticeFile(d)
  await assert.rejects(p.append([reset('a'), { v: 1, at: 1, exit: { id: 'x' } } as never]))
  assert.deepEqual(await p.list(), [])
  assert.equal(await readFile(join(d, 'practice.jsonl'), 'utf8').catch(() => ''), '')
})

test('exportData/importData round-trip; import skips broken lines', async () => {
  const d = await dir()
  const a = createPracticeFile(d)
  await a.append([reset('a'), exit('b')])
  const text = await a.exportData()
  const d2 = await dir()
  const b = createPracticeFile(d2)
  await b.importData('garbage\n' + text + '{"v":1}\n')
  assert.deepEqual(await b.list(), [reset('a'), exit('b')])
  assert.equal(await b.exportData(), text)
})

test('a missing file reads as empty; any other read error rejects list and exportData', async () => {
  const d = await dir()
  assert.deepEqual(await createPracticeFile(d).list(), [])
  assert.equal(await createPracticeFile(d).exportData(), '')
  await mkdir(join(d, 'practice.jsonl'))
  const p = createPracticeFile(d)
  await assert.rejects(p.list())
  await assert.rejects(p.exportData())
})
