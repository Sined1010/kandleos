import { Magnet, Redo2, Trash2, Undo2 } from 'lucide-react'
import { t } from '../shared/i18n'
import { ON } from '../renderer/src/components/barLook'
import { deleteWithNote, stepBack, TOOLS, useCanStep } from '../renderer/src/components/DrawingToolbar'
import { drawingsKey, useStore } from '../renderer/src/store/useStore'
import { ask } from './MessageBox'

/** Drawing tools along the bottom edge (thumb reach) while drawing; the chosen tool's name shows briefly above them. */
export default function DrawTools() {
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  const count = useStore((s) => s.drawings[drawingsKey(s)]?.length ?? 0)
  const symbol = useStore((s) => s.symbol)
  const clearDrawings = useStore((s) => s.clearDrawings)
  const magnet = useStore((s) => s.magnet)
  const setMagnet = useStore((s) => s.setMagnet)
  const canUndo = useCanStep(false)
  const canRedo = useCanStep(true)
  const active = TOOLS.find(([id]) => id === tool)
  const icon = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 disabled:opacity-30'
  return (
    // Same 96 px as the low watchlist sheet it replaces, so the chart above keeps its size.
    <div
      className="mobile-chrome draw-tools fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel px-2 pt-1"
      style={{ height: 'calc(6rem + var(--sab, 0px))', paddingBottom: 'var(--sab, 0px)' }}
    >
      {active && tool !== 'cursor' && (
        // Keyed by tool: each choice plays the fade anew.
        <div
          key={tool}
          role="status"
          className="tool-flash pointer-events-none fixed inset-x-0 flex justify-center px-4"
          style={{ bottom: 'calc(6rem + var(--sab, 0px) + 0.5rem)' }}
        >
          <span className="rounded-lg border border-line bg-panel/95 px-3 py-1.5 text-sm text-white shadow-xl shadow-black/40">
            {t(active[2]).split(/ \(| – /)[0]}
          </span>
        </div>
      )}
      <div className="flex items-center justify-end gap-1 px-1 pb-0.5">
        <button onClick={() => stepBack()} disabled={!canUndo} aria-label={t('Rückgängig')} className={icon}>
          <Undo2 size={18} />
        </button>
        <button onClick={() => stepBack(true)} disabled={!canRedo} aria-label={t('Wiederholen')} className={icon}>
          <Redo2 size={18} />
        </button>
        <button
          onClick={() => setMagnet(!magnet)}
          aria-pressed={magnet}
          className={`flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs ${magnet ? ON : 'text-muted'}`}
        >
          <Magnet size={14} />
          {t('Magnet')}
        </button>
        <button
          onClick={async () =>
            count &&
            (await ask(t('Alle {count} Zeichnungen für {symbol} löschen?', { count, symbol }), t('Löschen'), { danger: true })) &&
            deleteWithNote(clearDrawings, count)
          }
          disabled={!count}
          aria-label={t('Alle Zeichnungen löschen')}
          className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-xs text-down disabled:opacity-30"
        >
          <Trash2 size={14} />
          {t('Alle')}
        </button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto" role="toolbar" aria-label={t('Zeichenwerkzeuge')}>
        {TOOLS.filter(([id]) => id !== 'cursor').map(([id, Icon, label]) => (
          <button
            key={id}
            onClick={() => setTool(tool === id ? 'cursor' : id)}
            aria-label={t(label)}
            aria-pressed={tool === id}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tool === id ? 'bg-brand text-white shadow-glow' : 'bg-bg text-slate-300'}`}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
    </div>
  )
}
