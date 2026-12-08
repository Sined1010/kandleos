// Window side of the practice account: the booking lines in memory, appended to main's file (practiceFile.ts).
import { create } from 'zustand'
import { notice } from '../../../mobile/Notice'
import { t } from '../../../shared/i18n'
import { parsePracticeLine, type PracticeLine } from '../../../shared/practice'

/** Not persisted: the file in main is the record. `loaded` stays false until it was read (orders are blocked till then). */
export const usePractice = create<{ lines: PracticeLine[]; loaded: boolean }>(() => ({ lines: [], loaded: false }))

/** Reads the file once at start. */
export async function loadPractice(): Promise<void> {
  try {
    usePractice.setState({ lines: await window.api.practice.list(), loaded: true })
  } catch (err) {
    console.error('Übungskonto nicht lesbar:', err)
    notice(t('Übungskonto konnte nicht geladen werden'), undefined, 5000)
  }
}

export function bookPractice(all: PracticeLine[]): void {
  // Memory holds what main writes: the cleaned lines, and nothing of a batch main would refuse as a whole. A line kept
  // only here once reached the journal and its CSV (restored replay state, audit run-2, 08.12.).
  const lines = all.flatMap((l) => parsePracticeLine(l) ?? [])
  if (lines.length !== all.length) {
    console.error('Übungsbuchung abgelehnt:', all)
    notice(t('Übungsbuchung konnte nicht gespeichert werden'), undefined, 5000)
    return
  }
  if (!lines.length) return
  usePractice.setState((s) => ({ lines: [...s.lines, ...lines] }))
  window.api.practice.append(lines).catch((err) => {
    console.error('Übungsbuchung nicht gespeichert:', err)
    notice(t('Übungsbuchung konnte nicht gespeichert werden'), undefined, 5000)
  })
}
