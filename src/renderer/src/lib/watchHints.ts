import { t } from '../../../shared/i18n.ts'

/** A hint's bold first line and the lines below it (joined by "\n"; the hint shows them as lines). */
export type Hint = { name: string; detail: string }

const ALL = () => t('Rechtsklick oder ⋯: alle Aktionen')

/** Hint of a watchlist row. Sorted lists have no own order to drag into; pinned rows are neither dragged nor renamed. */
export function rowHint(display: string | undefined, symbol: string, mode: 'own' | 'sorted' | 'pinned'): Hint {
  // A name that is just the ticker (some sources return it) is no name of its own.
  const name = display && display !== symbol ? `${display} · ${symbol}` : symbol
  if (mode === 'pinned') return { name, detail: ALL() }
  const drag = mode === 'sorted' ? t('Ziehen: in anderen Ordner') : t('Ziehen: sortieren oder in anderen Ordner')
  return { name, detail: [drag, t('Doppelklick: umbenennen'), ALL()].join('\n') }
}

/** Hint of a folder name: the list heading, the open folder's bar (no clicks on the name) or a folder tile. */
export function folderHint(name: string, where: 'list' | 'bar' | 'tile'): Hint {
  const lines =
    where === 'list'
      ? [t('Klick: auf- oder zuklappen'), t('Doppelklick: umbenennen'), ALL()]
      : where === 'tile'
        ? [t('Klick: öffnen'), ALL()]
        : [ALL()]
  return { name, detail: lines.join('\n') }
}
