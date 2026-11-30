import test from 'node:test'
import assert from 'node:assert/strict'
import { Console } from 'node:console'
import { Writable } from 'node:stream'
import { quietConsole } from './quietConsole.ts'

// A terminal that is gone: every write fails, as on Linux after the terminal KandleOS was started from was closed.
const closedTerminal = () => new Writable({ write: (_chunk, _enc, cb) => cb(Object.assign(new Error('EIO: i/o error, write'), { code: 'EIO' })) })

/** Two console writes, the second before the first one's error arrives, as in the crash; resolves with the errors that escaped. */
async function escaped(stream: Writable): Promise<unknown[]> {
  const errors: unknown[] = []
  const catcher = (e: unknown) => errors.push(e)
  // node --test fails a test on an uncaught error; take them over for the length of this one.
  const before = process.listeners('uncaughtException')
  process.removeAllListeners('uncaughtException')
  process.on('uncaughtException', catcher)
  try {
    const c = new Console({ stdout: stream, stderr: stream })
    c.error('Speichern fehlgeschlagen:', 'a')
    process.nextTick(() => c.error('Speichern fehlgeschlagen:', 'b'))
    await new Promise((r) => setTimeout(r, 50))
  } finally {
    process.removeListener('uncaughtException', catcher)
    for (const l of before) process.on('uncaughtException', l)
  }
  return errors
}

test('without the fix a closed terminal escapes as an uncaught error (the crash dialog)', async () => {
  assert.ok((await escaped(closedTerminal())).length > 0)
})

test('quietConsole: console writes to a closed terminal or pipe no longer escape', async () => {
  const stream = closedTerminal()
  quietConsole([stream])
  assert.deepEqual(await escaped(stream), [])
})
