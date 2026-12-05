// The paper-trading bookings on disk (userData/practice/practice.jsonl): one JSON line per booking, only ever
// appended to. No electron import, so the tests can point it at a temporary folder.
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from './atomicFile.ts'
import { parsePracticeLine, type PracticeLine } from '../shared/practice.ts'

function parseLine(text: string): PracticeLine | null {
  try {
    return parsePracticeLine(JSON.parse(text))
  } catch {
    return null
  }
}

export function createPracticeFile(dir: string) {
  const file = join(dir, 'practice.jsonl')
  // One operation at a time, so appends and rewrites never interleave.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn)
    queue = run.catch(() => {})
    return run
  }
  // Only a missing file is an empty account; any other error (locked, no rights) must not look like one.
  const read = () => readFile(file, 'utf8').catch((e) => { if (e?.code === 'ENOENT') return ''; throw e })

  return {
    list: () =>
      serial(async () =>
        (await read())
          .split('\n')
          .filter((l) => l.trim())
          .map(parseLine)
          .filter((l): l is PracticeLine => !!l)
      ),
    /** Checks every line first; one invalid line throws and nothing of the batch is written. */
    append: (lines: PracticeLine[]) =>
      serial(async () => {
        const good = lines.map(parsePracticeLine)
        if (good.some((l) => !l)) throw new Error('invalid practice line')
        if (!good.length) return
        // Only for the newline check: a failed read must not stop the booking.
        const old = await read().catch(() => '')
        await mkdir(dir, { recursive: true })
        // A half-written last line (crash) must not swallow the first new one.
        await appendFile(file, (old && !old.endsWith('\n') ? '\n' : '') + good.map((l) => JSON.stringify(l) + '\n').join(''), 'utf8')
      }),
    exportData: () => serial(read),
    /** Replaces the file with the valid lines of a backup; broken ones are skipped. */
    importData: (text: string) =>
      serial(async () => {
        const good = text.split('\n').filter((l) => l.trim()).map(parseLine).filter((l): l is PracticeLine => !!l)
        await mkdir(dir, { recursive: true })
        await writeFileAtomic(file, good.map((l) => JSON.stringify(l) + '\n').join(''))
      })
  }
}

export type PracticeFile = ReturnType<typeof createPracticeFile>
